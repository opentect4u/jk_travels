"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

export type Period = "current" | "upcoming" | "expired";

/** One row of the agreement table (GET /supplier-rates). */
export interface AgreementRow {
  id: number;
  supplierName: string;
  owner: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string;
  period: Period;
  hasCopy: boolean;
  rateSets: number;
  cities: number;
  branchId: number;
  branchName: string | null;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** One agreement (GET /supplier-rates/:id). */
export interface Agreement {
  id: number;
  supplierId: number;
  supplierName: string;
  owner: string;
  fromDate: string;
  toDate: string;
  period: Period;
  hasCopy: boolean;
  branchId: number;
  branchName: string | null;
  rateSets: number;
}

export interface AgreementFormOptions {
  suppliers: { id: number; name: string; owner: string; branchId: number; branchName: string | null }[];
  showBranch: boolean;
  /** End date of the supplier's latest other agreement (the new one should start after it). */
  lastEnd: string | null;
  file: { label: string; maxBytes: number; extensions: string[] };
}

export interface RateSetRow {
  id: number;
  cityId: number;
  city: string;
  state: string | null;
  vehicleTypeId: number;
  vehicleType: string;
  billingPattern: string | null;
  duties: number;
  minRate: number | null;
  /** Encrypted id for URLs. */
  ref: string;
}

export interface DutyRow {
  id: number;
  dutyTypeId: number;
  /** The figures may be blank (the rate card lets them be left empty). */
  minHr: number | null;
  minKm: number | null;
  basicRate: number | null;
  extraKmRate: string | null;
  extraHrRate: number | null;
  applicable: boolean;
  nextMoveKm: number;
  nextMoveHr: number;
  nextMove: number;
}

export interface RateSet {
  id: number;
  cityId: number;
  city: string;
  vehicleTypeId: number;
  vehicleType: string;
  billingPatternId: number;
  overTime: number;
  outstation: number;
  outstationOvernight: number;
  sunday: number;
  earlyStart: number;
  earlyStartTime: string;
  night: number;
  nightTime: string;
  extraDuty: number;
  driverDaily: number;
  duties: DutyRow[];
}

export interface RateFormOptions {
  agreement: Agreement;
  cities: { id: number; name: string; state: string | null }[];
  vehicleTypes: { id: number; name: string }[];
  dutyTypes: { id: number; name: string }[];
  billingPatterns: { id: number; name: string }[];
  defaultBillingPatternId: number;
  maxAmount: number;
}

export const agreementKeys = {
  all: ["admin", "supplier-rates"] as const,
  detail: (id: number) => ["admin", "supplier-rates", "detail", id] as const,
  options: (supplierId: string, exceptId: number) => ["admin", "supplier-rates", "form-options", supplierId, exceptId] as const,
  sets: (id: number) => ["admin", "supplier-rates", "sets", id] as const,
  set: (id: number, setId: number) => ["admin", "supplier-rates", "set", id, setId] as const,
  setOptions: (id: number) => ["admin", "supplier-rates", "set-options", id] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
const fresh = { retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false } as const;

export const useAgreement = (id: number | null) =>
  useQuery({ queryKey: agreementKeys.detail(id ?? 0), queryFn: () => apiRequest<Agreement>(`/supplier-rates/${id}`), enabled: id !== null, ...fresh });

export const useAgreementFormOptions = (supplierId: string, exceptId = 0) =>
  useQuery({
    queryKey: agreementKeys.options(supplierId, exceptId),
    queryFn: () => apiRequest<AgreementFormOptions>(`/supplier-rates/form-options?supplierId=${encodeURIComponent(supplierId)}&exceptId=${exceptId}`),
    gcTime: 0, staleTime: 0, refetchOnWindowFocus: false, placeholderData: (prev) => prev,
  });

/** A saved copy as a Blob (fetched with the session cookie). */
export async function fetchAgreementFile(id: number): Promise<Blob> {
  const res = await fetch(`/api/supplier-rates/${id}/file`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}

/** Open the copy in a new tab WITHOUT putting the id in a visible address. */
export async function openAgreementFile(id: number) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const url = URL.createObjectURL(await fetchAgreementFile(id));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Create (no id) or update (id) an agreement. `body` is multipart FormData built by the form. */
export function useSaveAgreement(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: FormData) => apiRequest<{ id: number }>(id ? `/supplier-rates/${id}` : "/supplier-rates", { method: id ? "PUT" : "POST", body, headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: agreementKeys.all }),
  });
}

export const useRateSets = (id: number | null) =>
  useQuery({ queryKey: agreementKeys.sets(id ?? 0), queryFn: () => apiRequest<{ agreement: Agreement; sets: Omit<RateSetRow, "ref">[] }>(`/supplier-rates/${id}/rates`), enabled: id !== null, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

export const useRateFormOptions = (id: number | null) =>
  useQuery({ queryKey: agreementKeys.setOptions(id ?? 0), queryFn: () => apiRequest<RateFormOptions>(`/supplier-rates/${id}/rates/form-options`), enabled: id !== null, ...fresh });

export const useRateSet = (id: number | null, setId: number | null) =>
  useQuery({ queryKey: agreementKeys.set(id ?? 0, setId ?? 0), queryFn: () => apiRequest<{ agreement: Agreement; set: RateSet }>(`/supplier-rates/${id}/rates/${setId}`), enabled: id !== null && setId !== null, ...fresh });

/** Create (no setId) or update (setId) a rate set with its duty chart. */
export function useSaveRateSet(id: number, setId?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: unknown) =>
      apiRequest<{ id: number }>(setId ? `/supplier-rates/${id}/rates/${setId}` : `/supplier-rates/${id}/rates`, { method: setId ? "PUT" : "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: agreementKeys.all }),
  });
}

// ---- the rate card screen (contract dates + vehicle group + city -> duty chart, allowances, early start & night) -----------------
export interface Contract { id: number; fromDate: string; toDate: string; period: Period }
export interface CardSupplier { id: number; name: string; owner: string; /** The linked customer when the supplier is also a customer. */ customerName: string | null; active: boolean }
export interface SupplierContracts { supplier: CardSupplier; contracts: Contract[]; lastEnd: string | null }
export interface RateCard { set: RateSet | null; dutyTypes: { id: number; name: string; minHr: number | null; minKm: number | null }[]; billingPatterns: { id: number; name: string }[]; defaultBillingPatternId: number }

export const useSupplierContracts = (supplierId: number | null) =>
  useQuery({ queryKey: [...agreementKeys.all, "contracts", supplierId ?? 0], queryFn: () => apiRequest<SupplierContracts>(`/supplier-rates/supplier/${supplierId}`), enabled: supplierId !== null, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** Saved rates for one contract + vehicle group + city (cityId 0 = all cities); `set` is null while nothing is saved. */
export const useRateCard = (agreementId: number | null, cityId: string, vehicleTypeId: string) =>
  useQuery({
    queryKey: [...agreementKeys.all, "card", agreementId ?? 0, cityId, vehicleTypeId],
    queryFn: () => apiRequest<RateCard>(`/supplier-rates/${agreementId}/card?cityId=${cityId}&vehicleTypeId=${vehicleTypeId}`),
    enabled: agreementId !== null && cityId !== "" && vehicleTypeId !== "", ...fresh,
  });

export function useSaveRateCard(agreementId: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: unknown) => apiRequest<{ id: number }>(`/supplier-rates/${agreementId}/card`, { method: "PUT", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: agreementKeys.all }),
  });
}
