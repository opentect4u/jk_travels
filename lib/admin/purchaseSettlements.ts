"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** Operations > Purchase - Settlement (backend: services/purchaseSettlement.service.js). */
export const purchaseSettlementKeys = { all: ["admin", "purchase-settlements"] as const };
export const SETTLEMENT_LIST_KEY = "purchase-settlement-list";

export interface SettlementOptions {
  suppliers: { id: number; name: string; branchId: number; branchName: string | null }[];
  cities: { id: number; label: string }[];
  today: string;
  limits: { maxAmount: number; maxPicked: number; maxLength: { remarks: number } };
}
export const useSettlementOptions = () =>
  useQuery({ queryKey: [...purchaseSettlementKeys.all, "options"] as const, queryFn: () => apiRequest<SettlementOptions>("/purchase-settlements/options"), staleTime: 60_000, refetchOnWindowFocus: false });

export interface SettleFilters { supplierId: string; cityId: string; from: string; to: string }
export interface CandidatePayment { id: number; paymentNo: string; paymentDate: string; paymentType: string; paymentMode: string; chqTxnNo: string; chqTxnDate: string | null; bankName: string | null; amount: number }
export interface CandidateInvoice { id: number; invoiceNo: string; invoiceDate: string; supplierInvoiceNo: string | null; city: string | null; total: number; tds: number; payable: number; paid: number; amount: number } // amount = the balance still to pay
export interface Candidates { payments: CandidatePayment[]; invoices: CandidateInvoice[]; capped: boolean; max: number }

const qs = (f: SettleFilters) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v); return p.toString(); };
/** Runs only when `submitted` is set (the Search button). */
export const useCandidates = (submitted: SettleFilters | null) =>
  useQuery({ queryKey: [...purchaseSettlementKeys.all, "candidates", submitted] as const, queryFn: () => apiRequest<Candidates>(`/purchase-settlements/candidates?${qs(submitted as SettleFilters)}`), enabled: submitted !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

export interface SettlementPayload { supplierId: number; cityId: number; invoiceIds: number[]; paymentIds: number[]; discount: string; remarks: string; applied: Record<number, string> }
const refresh = (qc: ReturnType<typeof useQueryClient>) => {
  for (const key of [SETTLEMENT_LIST_KEY, "purchase-invoice-list", "purchase-payment-list"]) void qc.invalidateQueries({ queryKey: ["admin", key] });
  void qc.invalidateQueries({ queryKey: purchaseSettlementKeys.all }); void qc.invalidateQueries({ queryKey: ["admin", "purchase-invoices"] }); void qc.invalidateQueries({ queryKey: ["admin", "purchase-payments"] });
};
export function useSaveSettlement() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SettlementPayload) => apiRequest<{ id: number; settlementNo: string; invoices: number; payments: number; invoiceValue: number; applied: number; outstanding: number }>("/purchase-settlements", { method: "POST", body: JSON.stringify(v), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refresh(qc),
  });
}
export function useCancelSettlement() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number; settlementNo: string }>(`/purchase-settlements/${v.id}/cancel`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refresh(qc),
  });
}

export type SettlementStage = "settled" | "cancelled" | "all";
export interface SettlementRow {
  id: number; settlementNo: string; status: "1" | "2"; supplier: string; supplierId: number; settlementDate: string;
  invoiceValue: number; paymentValue: number; discount: number; outstanding: number; remarks: string; cancelledAt: string | null; invoiceCount: number; paymentCount: number;
}
export interface SettlementItem { kind: "invoice" | "payment"; refId: number; docNo: string; docDate: string; amount: number; applied: number }
export interface SettlementView extends SettlementRow {
  billingName: string; invoices: SettlementItem[]; payments: SettlementItem[];
  company: { name: string; address: string; phones: string; email: string; gstin: string; pan: string } | null;
}
export const useSettlementView = (id: number | null) =>
  useQuery({ queryKey: [...purchaseSettlementKeys.all, "view", id] as const, queryFn: () => apiRequest<SettlementView>(`/purchase-settlements/${id}`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export const useSettlementActivity = (id: number | null) =>
  useQuery({ queryKey: [...purchaseSettlementKeys.all, "activity", id] as const, queryFn: () => apiRequest<{ settlementNo: string; rows: { activity: string; at: string; by: string | null }[] }>(`/purchase-settlements/${id}/activity`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** Downloads the settlement statement as a PDF file (fetched with the session cookie). */
export async function downloadSettlementPdf(id: number, settlementNo: string) {
  const res = await fetch(`/api/purchase-settlements/${id}/pdf`);
  if (!res.ok) throw new Error(res.status === 403 ? "You are not allowed to download this settlement." : "The PDF could not be made. Please try again.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${settlementNo}.pdf`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface SettlementEmailDefaults { settlementNo: string; to: string[]; subject: string; message: string; limits: { maxRecipients: number; maxSubject: number; maxMessage: number } }
export const useSettlementEmailDefaults = (id: number | null) =>
  useQuery({ queryKey: [...purchaseSettlementKeys.all, "email", id] as const, queryFn: () => apiRequest<SettlementEmailDefaults>(`/purchase-settlements/${id}/email`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useSendSettlementEmail() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; to: string[]; subject: string; message: string }) =>
      apiRequest<{ sent: number; simulated: boolean }>(`/purchase-settlements/${v.id}/email`, { method: "POST", body: JSON.stringify({ to: v.to, subject: v.subject, message: v.message }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: purchaseSettlementKeys.all }),
  });
}
