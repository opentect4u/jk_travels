"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { DivisionOption } from "./salesInvoices";

/** Operations > Sales - Settlement (backend: services/salesSettlement.service.js). */
export const salesSettlementKeys = { all: ["admin", "sales-settlements"] as const };
export const SETTLEMENT_LIST_KEY = "sales-settlement-list";

export interface SettlementOptions {
  billingFrom: { value: string; label: string; code: string }[];
  customers: { id: number; name: string; branchId: number; branchName: string | null }[];
  divisions: DivisionOption[];
  cities: { id: number; label: string }[];
  today: string;
  limits: { maxAmount: number; maxPicked: number; maxLength: { remarks: number } };
}
export const useSettlementOptions = () =>
  useQuery({ queryKey: [...salesSettlementKeys.all, "options"] as const, queryFn: () => apiRequest<SettlementOptions>("/sales-settlements/options"), staleTime: 60_000, refetchOnWindowFocus: false });

export interface SettleFilters { billingFrom: string; customerId: string; divisionId: string; cityId: string; from: string; to: string }
export interface CandidateReceipt { id: number; receiptNo: string; receiptDate: string; paymentType: string; paymentMode: string; chqTxnNo: string; chqTxnDate: string | null; bankName: string | null; amount: number }
export interface CandidateInvoice { id: number; invoiceNo: string; invoiceDate: string; dueDate: string | null; division: string; city: string | null; total: number; advance: number; payable: number; received: number; amount: number } // amount = the balance still to receive
export interface Candidates { receipts: CandidateReceipt[]; invoices: CandidateInvoice[]; capped: boolean; max: number }

const qs = (f: SettleFilters) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v); return p.toString(); };
/** Runs only when `submitted` is set (the Search button). */
export const useCandidates = (submitted: SettleFilters | null) =>
  useQuery({ queryKey: [...salesSettlementKeys.all, "candidates", submitted] as const, queryFn: () => apiRequest<Candidates>(`/sales-settlements/candidates?${qs(submitted as SettleFilters)}`), enabled: submitted !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

export interface SettlementPayload { billingFrom: string; customerId: number; divisionId: number; cityId: number; invoiceIds: number[]; receiptIds: number[]; tds: string; adjustment: string; remarks: string; applied: Record<number, string> }
const refresh = (qc: ReturnType<typeof useQueryClient>) => {
  for (const key of [SETTLEMENT_LIST_KEY, "sales-invoice-list", "sales-receipt-list"]) void qc.invalidateQueries({ queryKey: ["admin", key] });
  void qc.invalidateQueries({ queryKey: salesSettlementKeys.all }); void qc.invalidateQueries({ queryKey: ["admin", "sales-invoices"] }); void qc.invalidateQueries({ queryKey: ["admin", "sales-receipts"] });
};
export function useSaveSettlement() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SettlementPayload) => apiRequest<{ id: number; settlementNo: string; invoices: number; receipts: number; invoiceValue: number; applied: number; outstanding: number }>("/sales-settlements", { method: "POST", body: JSON.stringify(v), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refresh(qc),
  });
}
export function useCancelSettlement() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number; settlementNo: string }>(`/sales-settlements/${v.id}/cancel`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refresh(qc),
  });
}

export type SettlementStage = "settled" | "cancelled" | "all";
export interface SettlementRow {
  id: number; settlementNo: string; billingFrom: string; billingLabel: string; status: "1" | "2"; customer: string; customerId: number; settlementDate: string;
  invoiceValue: number; receiptValue: number; tds: number; adjustment: number; outstanding: number; remarks: string; cancelledAt: string | null; invoiceCount: number; receiptCount: number;
}
export interface SettlementItem { kind: "invoice" | "receipt"; refId: number; docNo: string; docDate: string; amount: number; applied: number }
export interface SettlementView extends SettlementRow {
  billingName: string; invoices: SettlementItem[]; receipts: SettlementItem[];
  company: { name: string; address: string; phones: string; email: string; gstin: string; pan: string } | null;
}
export const useSettlementView = (id: number | null) =>
  useQuery({ queryKey: [...salesSettlementKeys.all, "view", id] as const, queryFn: () => apiRequest<SettlementView>(`/sales-settlements/${id}`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export const useSettlementActivity = (id: number | null) =>
  useQuery({ queryKey: [...salesSettlementKeys.all, "activity", id] as const, queryFn: () => apiRequest<{ settlementNo: string; rows: { activity: string; at: string; by: string | null }[] }>(`/sales-settlements/${id}/activity`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** Downloads the settlement statement as a PDF file (fetched with the session cookie). */
export async function downloadSettlementPdf(id: number, settlementNo: string) {
  const res = await fetch(`/api/sales-settlements/${id}/pdf`);
  if (!res.ok) throw new Error(res.status === 403 ? "You are not allowed to download this settlement." : "The PDF could not be made. Please try again.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${settlementNo}.pdf`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface SettlementEmailDefaults { settlementNo: string; to: string[]; subject: string; message: string; limits: { maxRecipients: number; maxSubject: number; maxMessage: number } }
export const useSettlementEmailDefaults = (id: number | null) =>
  useQuery({ queryKey: [...salesSettlementKeys.all, "email", id] as const, queryFn: () => apiRequest<SettlementEmailDefaults>(`/sales-settlements/${id}/email`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useSendSettlementEmail() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; to: string[]; subject: string; message: string }) =>
      apiRequest<{ sent: number; simulated: boolean }>(`/sales-settlements/${v.id}/email`, { method: "POST", body: JSON.stringify({ to: v.to, subject: v.subject, message: v.message }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: salesSettlementKeys.all }),
  });
}
