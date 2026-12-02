"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/**
 * Documents and the printable rate chart of a rate CONTRACT. Shared by the two rate screens, which only differ in the API prefix:
 * "division-rates" (customer divisions) and "supplier-rates" (suppliers).
 */
export type RateApi = "division-rates" | "supplier-rates";
type Period = "current" | "upcoming" | "expired";

// ---- documents of a contract (several per contract) ---------------------------------------------------------------------------
export interface ContractDocument { id: number; name: string; addedOn: string; isPdf: boolean }
export interface ContractDocuments { documents: ContractDocument[]; max: number; extensions: string[]; maxBytes: number }

const docKey = (api: RateApi, agreementId: number) => ["admin", api, "documents", agreementId] as const;

export const useContractDocuments = (api: RateApi, agreementId: number | null) =>
  useQuery({ queryKey: docKey(api, agreementId ?? 0), queryFn: () => apiRequest<ContractDocuments>(`/${api}/${agreementId}/documents`), enabled: agreementId !== null, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** Upload ONE file to a contract (call once per file). */
export function useUploadContractDocument(api: RateApi, agreementId: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("document", file);
      return apiRequest<{ id: number }>(`/${api}/${agreementId}/documents`, { method: "POST", body, headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: docKey(api, agreementId) }),
  });
}

export function useRemoveContractDocument(api: RateApi, agreementId: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (docId: number) => apiRequest<{ id: number }>(`/${api}/${agreementId}/documents/${docId}/remove`, { method: "PUT", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: docKey(api, agreementId) }),
  });
}

/** Open a saved document in a new tab (fetched with the session cookie, so no ids end up in the visible address). */
export async function openContractDocument(api: RateApi, agreementId: number, docId: number) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const res = await fetch(`/api/${api}/${agreementId}/documents/${docId}/file`);
    if (!res.ok) throw new Error("The file could not be opened.");
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

// ---- the printable rate chart of a contract -----------------------------------------------------------------------------------
export interface PrintDuty { dutyType: string; minHr: number; minKm: number; basicRate: number; extraKmRate: string; extraHrRate: number }
export interface PrintSet {
  id: number; city: string; state: string | null; vehicleType: string; billingPattern: string | null;
  overTime: number; outstation: number; outstationOvernight: number; sunday: number; earlyStart: number; earlyStartTime: string | null; night: number; nightTime: string | null; extraDuty: number; driverDaily: number;
  duties: PrintDuty[];
}
/** `division` for a customer's division contract, `supplier` for a supplier contract. */
export interface PrintData {
  division?: { name: string; customerName: string; branchName: string | null };
  supplier?: { name: string; owner: string; mobile: string; branchName: string | null };
  contract: { id: number; fromDate: string; toDate: string; period: Period };
  sets: PrintSet[];
  documents: ContractDocument[];
}
export const useRatePrintData = (api: RateApi, agreementId: number | null, enabled: boolean) =>
  useQuery({ queryKey: ["admin", api, "print", agreementId ?? 0], queryFn: () => apiRequest<PrintData>(`/${api}/${agreementId}/print`), enabled: enabled && agreementId !== null, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

// ---- copy the rates of another customer division / supplier -------------------------------------------------------------------
/** One contract the rates can be copied from; `title` / `subtitle` = customer + division, or supplier + owner. */
export interface CopySource { id: number; fromDate: string; toDate: string; period: Period; rateSets: number; title: string; subtitle: string; phone: string }
export interface CopyResult { sets: number; added: number; replaced: number; vehicleGroups: string[]; cities: string[]; source: { title: string; subtitle: string; fromDate: string; toDate: string } }

interface RawSource { id: number; fromDate: string; toDate: string; period: Period; rateSets: number; phone: string; customerName?: string; divisionName?: string; supplierName?: string; owner?: string }
interface RawResult extends Omit<CopyResult, "source"> { source: { fromDate: string; toDate: string; customerName?: string; divisionName?: string; supplierName?: string; owner?: string } }
const names = (r: { customerName?: string; divisionName?: string; supplierName?: string; owner?: string }) =>
  r.supplierName !== undefined ? { title: r.supplierName, subtitle: r.owner ?? "" } : { title: r.customerName ?? "", subtitle: r.divisionName ?? "" };

export const useCopySources = (api: RateApi, agreementId: number | null, enabled: boolean) =>
  useQuery({
    queryKey: ["admin", api, "copy-sources", agreementId ?? 0],
    queryFn: async () => (await apiRequest<{ sources: RawSource[] }>(`/${api}/${agreementId}/copy-sources`)).sources.map((s): CopySource => ({ id: s.id, fromDate: s.fromDate, toDate: s.toDate, period: s.period, rateSets: s.rateSets, phone: s.phone, ...names(s) })),
    enabled: enabled && agreementId !== null, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false,
  });

export function useCopyRates(api: RateApi, agreementId: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (sourceAgreementId: number): Promise<CopyResult> => {
      const r = await apiRequest<RawResult>(`/${api}/${agreementId}/copy`, { method: "PUT", body: JSON.stringify({ sourceAgreementId }), headers: { "X-CSRF-Token": await csrf() } });
      return { ...r, source: { fromDate: r.source.fromDate, toDate: r.source.toDate, ...names(r.source) } };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", api] }),
  });
}
