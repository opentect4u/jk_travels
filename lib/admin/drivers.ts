"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

export type DriverFileKind = "image" | "dl" | "aadhar" | "pan" | "voterId" | "authLetter";
export type LicenceStatus = "expired" | "expiring" | "valid";

/** One row of the driver table (GET /drivers). */
export interface DriverRow {
  id: number;
  name: string;
  gender: "M" | "F";
  mobile: string;
  mobile2: string;
  email: string;
  dlNo: string;
  dlExpire: string; // YYYY-MM-DD
  licenceStatus: LicenceStatus;
  startTime: string;
  endTime: string;
  active: boolean;
  branchId: number;
  branchName: string | null;
  hasImage: boolean;
  imageV: string; // changes when the photo changes (cache-buster for the thumbnail)
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** Everything the form and the view dialog need (GET /drivers/:id). */
export interface DriverDetail {
  id: number;
  name: string;
  gender: "M" | "F";
  dob: string | null;
  mobile: string;
  mobile2: string;
  email: string;
  permanentAddress: string;
  presentAddress: string;
  dlNo: string;
  dlExpire: string;
  licenceStatus: LicenceStatus;
  aadharNo: string;
  panNo: string;
  voterIdNo: string;
  salary: string;
  overtime: string;
  nightAllowance: string;
  overNightAllowance: string;
  kmAllowance: string;
  carWashingCharge: string;
  authLetterNo: string;
  authLetterValidUpto: string | null;
  /** null while no validity date is saved. */
  authLetterStatus: LicenceStatus | null;
  hasAuthLetter: boolean;
  startTime: string;
  endTime: string;
  active: boolean;
  branchId: number;
  branchName: string | null;
  hasImage: boolean;
  hasDl: boolean;
  hasAadhar: boolean;
  hasPan: boolean;
  hasVoterId: boolean;
}

export interface DriverFormOptions {
  branches: { id: number; name: string; code: string }[];
  /** Branch mode: the driver always belongs to the active branch. */
  branchLocked: boolean;
  activeBranchId: number | null;
  licenceWarnDays: number;
  files: Record<DriverFileKind, { label: string; maxBytes: number; extensions: string[] }>;
}

export const driverKeys = {
  all: ["admin", "drivers"] as const,
  detail: (id: number) => ["admin", "drivers", "detail", id] as const,
  options: ["admin", "drivers", "form-options"] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const useDriver = (id: number | null) =>
  useQuery({ queryKey: driverKeys.detail(id ?? 0), queryFn: () => apiRequest<DriverDetail>(`/drivers/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

export const useDriverFormOptions = () =>
  useQuery({ queryKey: driverKeys.options, queryFn: () => apiRequest<DriverFormOptions>("/drivers/form-options"), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** A saved file as a Blob (fetched with the session cookie). Throws if there is none or it is missing on the server. */
export async function fetchDriverFile(id: number, kind: DriverFileKind): Promise<Blob> {
  const res = await fetch(`/api/drivers/${id}/files/${kind}`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}

/** Open a saved file in a new tab WITHOUT putting the driver id in a visible address. */
export async function openDriverFile(id: number, kind: DriverFileKind) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const url = URL.createObjectURL(await fetchDriverFile(id, kind));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Create (no id) or update (id). `body` is multipart FormData built by the form (fields + files). */
export function useSaveDriver(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: FormData) =>
      apiRequest<{ id: number }>(id ? `/drivers/${id}` : "/drivers", { method: id ? "PUT" : "POST", body, headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: driverKeys.all }),
  });
}
