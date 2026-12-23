"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** Operations > Purchase - Payment (backend: services/purchasePayment.service.js). */
export const purchasePaymentKeys = { all: ["admin", "purchase-payments"] as const };
export const PAYMENT_LIST_KEY = "purchase-payment-list";

export interface PaymentOptions {
  suppliers: { id: number; name: string; branchId: number; branchName: string | null }[];
  banks: { id: number; branchId: number; bankName: string; branchName: string; holder: string; accountNo: string }[];
  paymentTypes: { value: number; label: string }[];
  paymentModes: { value: number; label: string }[];
  cashModeId: number; today: string;
  limits: { maxAmount: number; maxLength: { chqTxnNo: number; remarks: number } };
}
export const usePaymentOptions = () =>
  useQuery({ queryKey: [...purchasePaymentKeys.all, "options"] as const, queryFn: () => apiRequest<PaymentOptions>("/purchase-payments/options"), staleTime: 60_000, refetchOnWindowFocus: false });

export type PaymentStage = "unsettled" | "settled" | "cancelled" | "all";
export interface PaymentRow {
  id: number; paymentNo: string; status: "1" | "2" | "3"; supplier: string; supplierId: number; branchId: number;
  paymentDate: string; paymentTypeId: number; paymentType: string; paymentModeId: number; paymentMode: string; chqTxnNo: string; chqTxnDate: string | null;
  bankId: number; bankName: string | null; bankBranch: string | null; bankHolder: string | null; bankAccountNo: string | null;
  amount: number; remarks: string; hasAttachment: boolean; createdAt: string; cancelledAt: string | null;
}
export interface PaymentView extends PaymentRow {
  billingName: string;
  company: { name: string; address: string; phones: string; email: string; gstin: string; pan: string } | null;
}

/** The fields of the form (strings, as typed). */
export interface PaymentFields { supplierId: string; paymentDate: string; paymentTypeId: string; paymentModeId: string; amount: string; chqTxnNo: string; chqTxnDate: string; bankId: string; remarks: string }

const send = async (csrf: () => Promise<string>, path: string, fields: Record<string, string>, file: File | null, removeAttachment: boolean) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (file) form.append("attachment", file);
  if (removeAttachment) form.append("removeAttachment", "1");
  return apiRequest<{ id: number; paymentNo: string; amount?: number }>(path, { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
};

const refresh = (qc: ReturnType<typeof useQueryClient>) => { void qc.invalidateQueries({ queryKey: ["admin", PAYMENT_LIST_KEY] }); void qc.invalidateQueries({ queryKey: purchasePaymentKeys.all }); };

export function useSavePayment() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: number; fields: PaymentFields; file: File | null; removeAttachment?: boolean }) =>
      send(csrf, v.id ? `/purchase-payments/${v.id}/edit` : "/purchase-payments", { ...v.fields }, v.file, Boolean(v.removeAttachment)),
    onSuccess: () => refresh(qc),
  });
}

export function useCancelPayment() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number; paymentNo: string }>(`/purchase-payments/${v.id}/cancel`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refresh(qc),
  });
}

export const usePaymentView = (id: number | null) =>
  useQuery({ queryKey: [...purchasePaymentKeys.all, "view", id] as const, queryFn: () => apiRequest<PaymentView>(`/purchase-payments/${id}`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

export interface PaymentActivityRow { activity: string; at: string; by: string | null }
export const usePaymentActivity = (id: number | null) =>
  useQuery({ queryKey: [...purchasePaymentKeys.all, "activity", id] as const, queryFn: () => apiRequest<{ paymentNo: string; rows: PaymentActivityRow[] }>(`/purchase-payments/${id}/activity`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** Downloads the payment as a PDF file (fetched with the session cookie). */
export async function downloadPaymentPdf(id: number, paymentNo: string) {
  const res = await fetch(`/api/purchase-payments/${id}/pdf`);
  if (!res.ok) throw new Error(res.status === 403 ? "You are not allowed to download this payment." : "The PDF could not be made. Please try again.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${paymentNo}.pdf`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface PaymentEmailDefaults { paymentNo: string; to: string[]; subject: string; message: string; limits: { maxRecipients: number; maxSubject: number; maxMessage: number } }
export const usePaymentEmailDefaults = (id: number | null) =>
  useQuery({ queryKey: [...purchasePaymentKeys.all, "email", id] as const, queryFn: () => apiRequest<PaymentEmailDefaults>(`/purchase-payments/${id}/email`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useSendPaymentEmail() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; to: string[]; subject: string; message: string }) =>
      apiRequest<{ sent: number; simulated: boolean }>(`/purchase-payments/${v.id}/email`, { method: "POST", body: JSON.stringify({ to: v.to, subject: v.subject, message: v.message }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: purchasePaymentKeys.all }),
  });
}

/** The attachment of a payment as a Blob (fetched with the session cookie), opened in a new tab. */
export async function openPaymentFile(id: number) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const res = await fetch(`/api/purchase-payments/${id}/file`);
    if (!res.ok) throw new Error("The file could not be opened.");
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}
