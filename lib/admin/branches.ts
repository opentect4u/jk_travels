"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** One row of the branch table (GET /branches). */
export interface BranchRow {
  id: number;
  name: string;
  code: string;
  type: string;
  mobile: string;
  email: string;
  workingAddress: string;
  city: string | null;
  state: string | null;
  gstNo: string;
  panNo: string;
  hasGstAttach: boolean;
  hasPanAttach: boolean;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** Everything the edit form needs (GET /branches/:id). */
export interface BranchDetail {
  id: number;
  type: string;
  name: string;
  code: string;
  stateId: number;
  cityId: number;
  mobile: string;
  email: string;
  registeredAddress: string;
  workingAddress: string;
  gstNo: string;
  panNo: string;
  msmeNo: string;
  hasGstAttach: boolean;
  hasPanAttach: boolean;
  hasMsmeAttach: boolean;
}

export interface FormOptions {
  states: { id: number; name: string }[];
  cities: { id: number; stateId: number; name: string }[];
  maxFileBytes: number;
  codeLength: { min: number; max: number };
}

/** Field values as typed in the form (all strings, like HTML inputs). */
export interface BranchValues {
  type: string;
  name: string;
  code: string;
  stateId: string;
  cityId: string;
  mobile: string;
  email: string;
  registeredAddress: string;
  workingAddress: string;
  gstNo: string;
  panNo: string;
  msmeNo: string;
}

export const branchKeys = {
  all: ["admin", "branches"] as const,
  detail: (id: number) => ["admin", "branches", "detail", id] as const,
  options: ["admin", "branches", "form-options"] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (it would not be safe to replace a half-edited form). */
export const useBranch = (id: number | null) =>
  useQuery({ queryKey: branchKeys.detail(id ?? 0), queryFn: () => apiRequest<BranchDetail>(`/branches/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

/** Open a saved attachment in a new tab WITHOUT putting the record id in a visible URL (it is fetched and shown from a temporary blob). */
export async function openBranchAttachment(id: number, kind: "gst" | "pan" | "msme") {
  const tab = window.open("", "_blank"); // opened first, in the click, so the browser does not treat it as a pop-up
  try {
    const res = await fetch(`/api/branches/${id}/files/${kind}`);
    if (!res.ok) throw new Error("The file could not be opened.");
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** States + cities for the dropdowns (small, changes rarely: cached for the session). */
export const useBranchFormOptions = () =>
  useQuery({ queryKey: branchKeys.options, queryFn: () => apiRequest<FormOptions>("/branches/form-options"), staleTime: Infinity });

export const isCodeAvailable = (code: string, exceptId?: number) =>
  apiRequest<{ available: boolean }>(`/branches/code-available?code=${encodeURIComponent(code)}${exceptId ? `&exceptId=${exceptId}` : ""}`).then((r) => r.available);

export interface SaveInput {
  values: BranchValues;
  gstFile: File | null;
  panFile: File | null;
  msmeFile: File | null;
  removeGst: boolean;
  removePan: boolean;
  removeMsme: boolean;
}

/** Create (no id) or update (id) a branch. Sends multipart/form-data so the GST / PAN files travel with the fields. */
export function useSaveBranch(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async ({ values, gstFile, panFile, msmeFile, removeGst, removePan, removeMsme }: SaveInput) => {
      const body = new FormData();
      for (const [k, v] of Object.entries(values)) body.append(k, v);
      if (gstFile) body.append("gstAttach", gstFile);
      if (panFile) body.append("panAttach", panFile);
      if (msmeFile) body.append("msmeAttach", msmeFile);
      if (removeGst) body.append("removeGstAttach", "1");
      if (removePan) body.append("removePanAttach", "1");
      if (removeMsme) body.append("removeMsmeAttach", "1");
      return apiRequest<{ id: number }>(id ? `/branches/${id}` : "/branches", { method: id ? "PUT" : "POST", body, headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: branchKeys.all }), // lists + details re-fetch next time they are shown
  });
}
