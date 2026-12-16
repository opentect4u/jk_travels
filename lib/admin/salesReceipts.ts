"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** Operations > Sales - Receipts (backend: services/salesReceipt.service.js). */
export const salesReceiptKeys = { all: ["admin", "sales-receipts"] as const };
export const RECEIPT_LIST_KEY = "sales-receipt-list";

export interface ReceiptOptions {
  billingFrom: { value: string; label: string; code: string }[];
  customers: { id: number; name: string; branchId: number; branchName: string | null }[];
  banks: { id: number; branchId: number; bankName: string; branchName: string; holder: string; accountNo: string }[];
  paymentTypes: { value: number; label: string }[];
  paymentModes: { value: number; label: string }[];
  cashModeId: number; today: string;
  limits: { maxAmount: number; maxLength: { chqTxnNo: number; remarks: number } };
}
export const useReceiptOptions = () =>
  useQuery({ queryKey: [...salesReceiptKeys.all, "options"] as const, queryFn: () => apiRequest<ReceiptOptions>("/sales-receipts/options"), staleTime: 60_000, refetchOnWindowFocus: false });

export type ReceiptStage = "unsettled" | "settled" | "cancelled" | "all";
export interface ReceiptRow {
  id: number; receiptNo: string; billingFrom: string; billingLabel: string; status: "1" | "2" | "3"; customer: string; customerId: number; branchId: number;
  receiptDate: string; paymentTypeId: number; paymentType: string; paymentModeId: number; paymentMode: string; chqTxnNo: string; chqTxnDate: string | null;
  bankId: number; bankName: string | null; bankBranch: string | null; bankHolder: string | null; bankAccountNo: string | null;
  amount: number; settlementNo: string | null; remarks: string; hasAttachment: boolean; createdAt: string; cancelledAt: string | null;
}
export interface ReceiptView extends ReceiptRow {
  billingName: string;
  company: { name: string; address: string; phones: string; email: string; gstin: string; pan: string } | null;
}

/** The fields of the form (strings, as typed). */
export interface ReceiptFields { billingFrom: string; customerId: string; receiptDate: string; paymentTypeId: string; paymentModeId: string; amount: string; chqTxnNo: string; chqTxnDate: string; bankId: string; remarks: string }

const send = async (csrf: () => Promise<string>, path: string, fields: Record<string, string>, file: File | null, removeAttachment: boolean) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (file) form.append("attachment", file);
  if (removeAttachment) form.append("removeAttachment", "1");
  return apiRequest<{ id: number; receiptNo: string; amount?: number }>(path, { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
};

const refresh = (qc: ReturnType<typeof useQueryClient>) => { void qc.invalidateQueries({ queryKey: ["admin", RECEIPT_LIST_KEY] }); void qc.invalidateQueries({ queryKey: salesReceiptKeys.all }); };

export function useSaveReceipt() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: number; fields: ReceiptFields; file: File | null; removeAttachment?: boolean }) =>
      send(csrf, v.id ? `/sales-receipts/${v.id}/edit` : "/sales-receipts", { ...v.fields }, v.file, Boolean(v.removeAttachment)),
    onSuccess: () => refresh(qc),
  });
}

export function useCancelReceipt() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number; receiptNo: string }>(`/sales-receipts/${v.id}/cancel`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refresh(qc),
  });
}

export const useReceiptView = (id: number | null) =>
  useQuery({ queryKey: [...salesReceiptKeys.all, "view", id] as const, queryFn: () => apiRequest<ReceiptView>(`/sales-receipts/${id}`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

export interface ReceiptActivityRow { activity: string; at: string; by: string | null }
export const useReceiptActivity = (id: number | null) =>
  useQuery({ queryKey: [...salesReceiptKeys.all, "activity", id] as const, queryFn: () => apiRequest<{ receiptNo: string; rows: ReceiptActivityRow[] }>(`/sales-receipts/${id}/activity`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** Downloads the receipt as a PDF file (fetched with the session cookie). */
export async function downloadReceiptPdf(id: number, receiptNo: string) {
  const res = await fetch(`/api/sales-receipts/${id}/pdf`);
  if (!res.ok) throw new Error(res.status === 403 ? "You are not allowed to download this receipt." : "The PDF could not be made. Please try again.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${receiptNo}.pdf`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface ReceiptEmailDefaults { receiptNo: string; to: string[]; subject: string; message: string; limits: { maxRecipients: number; maxSubject: number; maxMessage: number } }
export const useReceiptEmailDefaults = (id: number | null) =>
  useQuery({ queryKey: [...salesReceiptKeys.all, "email", id] as const, queryFn: () => apiRequest<ReceiptEmailDefaults>(`/sales-receipts/${id}/email`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useSendReceiptEmail() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; to: string[]; subject: string; message: string }) =>
      apiRequest<{ sent: number; simulated: boolean }>(`/sales-receipts/${v.id}/email`, { method: "POST", body: JSON.stringify({ to: v.to, subject: v.subject, message: v.message }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: salesReceiptKeys.all }),
  });
}

/** The attachment of a receipt as a Blob (fetched with the session cookie), opened in a new tab. */
export async function openReceiptFile(id: number) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const res = await fetch(`/api/sales-receipts/${id}/file`);
    if (!res.ok) throw new Error("The file could not be opened.");
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}
