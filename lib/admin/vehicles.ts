"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

export type VehicleFileKind = "image" | "rc" | "roadTax" | "pollution" | "cf" | "insurance" | "permit";
export type DocStatus = "expired" | "expiring" | "valid";
/** The six documents with a validity date: `field` is the form / API key, `fileKind` the attachment of that document. */
export type DocKey = "rc" | "roadTax" | "pollution" | "cf" | "insurance" | "permit";
export const DOC_FIELD: Record<DocKey, "rcUpto" | "roadTaxUpto" | "pollutionUpto" | "cfUpto" | "insuranceUpto" | "permitUpto"> = {
  rc: "rcUpto", roadTax: "roadTaxUpto", pollution: "pollutionUpto", cf: "cfUpto", insurance: "insuranceUpto", permit: "permitUpto",
};

/** One row of the vehicle table (GET /vehicles). */
export interface VehicleRow {
  id: number;
  carNo: string;
  ownerName: string;
  vehicleType: string | null;
  fuelType: string | null;
  kmplFrom: string;
  kmplTo: string;
  driverId: number | null;
  driverName: string | null;
  active: boolean;
  branchId: number;
  branchName: string | null;
  docStatus: DocStatus;
  docLabel: string; // the document that ends first
  docDate: string; // YYYY-MM-DD
  expiredDocs: number;
  expiringDocs: number;
  hasImage: boolean;
  imageV: string; // changes when the photo changes (cache-buster for the thumbnail)
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** Everything the form and the view dialog need (GET /vehicles/:id). */
export interface VehicleDetail {
  id: number;
  ownerName: string;
  carNo: string;
  chassisNo: string;
  engineNo: string;
  regDate: string;
  vehicleTypeId: number;
  vehicleType: string | null;
  fuelTypeId: number;
  fuelType: string | null;
  kmplFrom: string;
  kmplTo: string;
  driverId: number | null;
  driverName: string | null;
  driverMobile: string | null;
  rcUpto: string;
  roadTaxUpto: string;
  pollutionUpto: string;
  cfUpto: string;
  insuranceUpto: string;
  permitUpto: string;
  active: boolean;
  branchId: number;
  branchName: string | null;
  docStatus: DocStatus;
  hasImage: boolean;
  hasRc: boolean;
  hasRoadTax: boolean;
  hasPollution: boolean;
  hasCf: boolean;
  hasInsurance: boolean;
  hasPermit: boolean;
}

export interface VehicleFormOptions {
  branches: { id: number; name: string; code: string }[];
  /** Branch mode: the vehicle always belongs to the active branch. */
  branchLocked: boolean;
  activeBranchId: number | null;
  vehicleTypes: { id: number; name: string; branchId: number }[]; // branchId 0 = global (usable in every branch)
  drivers: { id: number; name: string; mobile: string; branchId: number }[];
  fuelTypes: { id: number; name: string }[];
  documents: { key: DocKey; field: string; label: string }[];
  expiryWarnDays: number;
  files: Record<VehicleFileKind, { label: string; maxBytes: number; extensions: string[] }>;
}

export const vehicleKeys = {
  all: ["admin", "vehicles"] as const,
  detail: (id: number) => ["admin", "vehicles", "detail", id] as const,
  options: ["admin", "vehicles", "form-options"] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const useVehicle = (id: number | null) =>
  useQuery({ queryKey: vehicleKeys.detail(id ?? 0), queryFn: () => apiRequest<VehicleDetail>(`/vehicles/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

export const useVehicleFormOptions = () =>
  useQuery({ queryKey: vehicleKeys.options, queryFn: () => apiRequest<VehicleFormOptions>("/vehicles/form-options"), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** A saved file as a Blob (fetched with the session cookie). Throws if there is none or it is missing on the server. */
export async function fetchVehicleFile(id: number, kind: VehicleFileKind): Promise<Blob> {
  const res = await fetch(`/api/vehicles/${id}/files/${kind}`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}

/** Open a saved file in a new tab WITHOUT putting the vehicle id in a visible address. */
export async function openVehicleFile(id: number, kind: VehicleFileKind) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const url = URL.createObjectURL(await fetchVehicleFile(id, kind));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Create (no id) or update (id). `body` is multipart FormData built by the form (fields + files). */
export function useSaveVehicle(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: FormData) =>
      apiRequest<{ id: number }>(id ? `/vehicles/${id}` : "/vehicles", { method: id ? "PUT" : "POST", body, headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: vehicleKeys.all }),
  });
}

/** One saved document (a renewal): every renewal of a type is kept, the latest `validUpto` is the current one. */
export interface VehicleDocEntry {
  id: number;
  docType: DocKey;
  validUpto: string; // YYYY-MM-DD
  hasFile: boolean;
  addedOn: string;
  isCurrent: boolean;
  status: DocStatus;
}

export const vehicleDocKeys = (id: number) => ["admin", "vehicles", "documents", id] as const;

/** Every entry (current + older) of every document type of one vehicle. */
export const useVehicleDocuments = (id: number | null) =>
  useQuery({ queryKey: vehicleDocKeys(id ?? 0), queryFn: async () => (await apiRequest<{ documents: VehicleDocEntry[] }>(`/vehicles/${id}/documents`)).documents, enabled: id !== null, retry: false, staleTime: 0 });

export async function fetchVehicleDocumentFile(vehicleId: number, docId: number): Promise<Blob> {
  const res = await fetch(`/api/vehicles/${vehicleId}/documents/${docId}/file`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}

/** Open the scanned copy of one entry (current or old) in a new tab without putting ids in the address bar. */
export async function openVehicleDocumentFile(vehicleId: number, docId: number) {
  const tab = window.open("", "_blank");
  try {
    const url = URL.createObjectURL(await fetchVehicleDocumentFile(vehicleId, docId));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Add a document / renewal (multipart: docType, validUpto, optional file under the field named like docType). */
export function useAddVehicleDocument(vehicleId: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: FormData) => apiRequest<{ id: number }>(`/vehicles/${vehicleId}/documents`, { method: "POST", body, headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "vehicles"] }),
  });
}

export function useRemoveVehicleDocument(vehicleId: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (docId: number) => apiRequest<{ id: number }>(`/vehicles/${vehicleId}/documents/${docId}`, { method: "DELETE", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "vehicles"] }),
  });
}
