"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { BookingBlock, Extra, InvoiceOptions } from "./salesInvoices";

/** Operations > Purchase - Invoice > Add Purchase Invoice (backend: services/purchaseInvoice.service.js). */
export const purchaseInvoiceKeys = { all: ["admin", "purchase-invoices"] as const };

export interface PurchaseOptions {
  suppliers: { id: number; name: string; owner: string | null; phone: string | null; branchId: number }[];
  today: string; from: string; to: string; homeStateCode: number;
  gstPresets: InvoiceOptions["gstPresets"];
  limits: { maxRows: number; maxBookings: number; maxAmount: number; supplierInvoiceNo: number; maxExtraRows: number; maxQty: number; maxLength: { supplierInvoiceNo: number; description: number; notes: number } };
}
export const usePurchaseOptions = () =>
  useQuery({ queryKey: [...purchaseInvoiceKeys.all, "options"] as const, queryFn: () => apiRequest<PurchaseOptions>("/purchase-invoices/options"), staleTime: 60_000, refetchOnWindowFocus: false });

export interface SupplierAddress {
  id: number; cityId: number; city: string; stateId: number | null; state: string | null; stateCode: string | null; address: string; gstin: string | null; pan: string | null;
  gstApplicable: boolean; gstPer: number; tdsApplicable: boolean; tdsPer: number;
}
export const useSupplierCities = (supplierId: number | null) =>
  useQuery({ queryKey: [...purchaseInvoiceKeys.all, "cities", supplierId] as const, queryFn: () => apiRequest<{ cities: SupplierAddress[] }>(`/purchase-invoices/supplier/${supplierId}/cities`), enabled: supplierId !== null, staleTime: 30_000, refetchOnWindowFocus: false });

export interface DutyRow {
  id: number; bookingNo: string; purchaseId: number; startDate: string; endDate: string; startTime: string | null; endTime: string | null;
  usageDay: number; usageHr: number; usageMin: number; usageKm: number; customer: string; division: string; guest: string | null;
  vehicleNo: string | null; usedVehicleType: string | null; billingVehicleType: string | null; dutyType: string | null; total: number;
}
export interface PurchaseSearch { address: SupplierAddress; rows: DutyRow[]; capped: boolean; max: number }
export interface PurchaseFilters { supplierId: string; cityId: string; from: string; to: string }
export const usePurchaseSearch = (v: PurchaseFilters | null) =>
  useQuery({ queryKey: [...purchaseInvoiceKeys.all, "search", v] as const, queryFn: () => apiRequest<PurchaseSearch>(`/purchase-invoices/search?${new URLSearchParams(Object.entries(v ?? {}).filter(([, x]) => x)).toString()}`), enabled: v !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** The invoice as it starts (nothing saved): the supplier's party block, the next number, one block of editable rows per duty, and the GST / TDS rows the supplier's address asks for. */
export interface PurchaseDraft {
  header: { supplier: { id: number; name: string; owner: string | null; phone: string | null }; address: SupplierAddress; invoiceNo: string; invoiceDate: string; defaultExtras: { kind: "tax" | "tds"; description: string; percent: number }[] };
  blocks: BookingBlock[];
}
export function usePurchaseDraft() {
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: { supplierId: string; cityId: string; bookingIds: number[] }) =>
      apiRequest<PurchaseDraft>("/purchase-invoices/preview", { method: "POST", body: JSON.stringify({ supplierId: Number(v.supplierId), cityId: Number(v.cityId), bookingIds: v.bookingIds }), headers: { "X-CSRF-Token": await csrf() } }),
  });
}

export interface SavedPurchaseInvoice { id: number; invoiceNo: string; total: number; payable: number; tds: number; bookings: number }
export interface PurchaseSavePayload {
  supplierId: string; cityId: string; invoiceDate: string; supplierInvoiceNo: string; supplierInvoiceDate: string; notes: string; file: File | null;
  bookings: { id: number; guestName?: string; rows: Record<string, { rate?: number | string; qty?: number | string; amount?: number | string }> }[];
  extras: Omit<Extra, "uid">[];
}
export function useSavePurchaseInvoice() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: PurchaseSavePayload) => {
      const form = new FormData();
      for (const k of ["supplierId", "cityId", "invoiceDate", "supplierInvoiceNo", "supplierInvoiceDate", "notes"] as const) form.append(k, v[k]);
      form.append("bookings", JSON.stringify(v.bookings)); form.append("extras", JSON.stringify(v.extras));
      if (v.file) form.append("attachment", v.file);
      return apiRequest<SavedPurchaseInvoice>("/purchase-invoices", { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "purchase-duties"] }); void qc.invalidateQueries({ queryKey: ["admin", "sales-duties"] }); void qc.invalidateQueries({ queryKey: ["admin", "purchase-invoice-list"] }); void qc.invalidateQueries({ queryKey: purchaseInvoiceKeys.all }); },
  });
}

// ---- lists (Unpaid / Paid / Cancelled / All), view & print, cancel ------------------------------------------------------------------------
export type PurchaseStage = "unpaid" | "paid" | "cancelled" | "all";
export interface PurchaseListRow {
  id: number; invoiceNo: string; status: "1" | "0"; supplier: string; gstin: string; city: string | null; invoiceDate: string; supplierInvoiceNo: string | null; supplierInvoiceDate: string | null;
  taxable: number; gst: number; total: number; tds: number; payable: number; settled: boolean; paid: number; balance: number; hasFile: boolean; bookings: number; cancelledAt: string | null; cancelledBy: string | null;
}
export interface PurchaseListSums { taxable: number; gst: number; amount: number; tds: number; payable: number }

/** One duty line of the printed invoice (Price + Ex. Hr + Ex. Km + Toll + Parking + Driver allowance + Others = Subtotal). */
export interface PurchasePrintRow {
  sr: number; id: number; bookingNo: string; passenger: string; vehicleType: string; vehicleNo: string; dutyType: string; startDate: string; usageHr: number; usageMin: number; usageKm: number;
  price: number; exHr: number; exKm: number; toll: number; parking: number; driverAllowance: number; others: number; subtotal: number;
}
interface Party { name: string; address: string | null; gstin: string | null; pan: string | null; state: string | null; stateCode: number | string | null }
export interface PurchaseInvoiceView {
  id: number; invoiceNo: string; status: "1" | "0"; invoiceDate: string; supplierInvoiceNo: string | null; supplierInvoiceDate: string | null; cancelledAt: string | null; hasFile: boolean;
  to: Party & { phones: string }; from: Party & { phone: string | null };
  rows: PurchasePrintRow[];
  totals: { hr: number; min: number; km: number; price: number; exHr: number; exKm: number; toll: number; parking: number; driverAllowance: number; others: number; subtotal: number };
  notes: string;
  money: { gross: number; discount: number; surcharge: number; taxable: number; nonTaxable: number; customRows: { label: string; amount: number }[]; taxes: { label: string; amount: number }[]; notes: number; roundOff: number; total: number; tds: { label: string; amount: number } | null; payable: number };
}
export const usePurchaseInvoiceView = (id: number | null) =>
  useQuery({ queryKey: [...purchaseInvoiceKeys.all, "view", id] as const, queryFn: () => apiRequest<PurchaseInvoiceView>(`/purchase-invoices/${id}`), enabled: id !== null, staleTime: 30_000, refetchOnWindowFocus: false });

/** Cancel a live, unsettled invoice: its duties go back to Unbilled. */
export function useCancelPurchaseInvoice() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number; invoiceNo: string; bookings: number }>(`/purchase-invoices/${v.id}/cancel`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "purchase-duties"] }); void qc.invalidateQueries({ queryKey: ["admin", "purchase-invoice-list"] }); void qc.invalidateQueries({ queryKey: purchaseInvoiceKeys.all }); },
  });
}

/** The supplier's own bill of an invoice, opened in a new tab (fetched with the session cookie). */
export async function openSupplierBill(id: number) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const res = await fetch(`/api/purchase-invoices/${id}/file`);
    if (!res.ok) throw new Error("The file could not be opened.");
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) { tab?.close(); throw err; }
}

// ---- View Activity, Download, Email ----------------------------------------------------------------------------------------------------
export interface PurchaseActivityRow { activity: string; at: string; by: string | null }
export const usePurchaseInvoiceActivity = (id: number | null) =>
  useQuery({ queryKey: [...purchaseInvoiceKeys.all, "activity", id] as const, queryFn: () => apiRequest<{ invoiceNo: string; rows: PurchaseActivityRow[] }>(`/purchase-invoices/${id}/activity`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** Downloads the invoice as a PDF file (fetched with the session cookie, saved through a temporary link). */
export async function downloadPurchaseInvoicePdf(id: number, invoiceNo: string) {
  const res = await fetch(`/api/purchase-invoices/${id}/pdf`);
  if (!res.ok) throw new Error(res.status === 403 ? "You are not allowed to download this invoice." : "The PDF could not be made. Please try again.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${invoiceNo}.pdf`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface PurchaseEmailDefaults { invoiceNo: string; to: string[]; subject: string; message: string; limits: { maxRecipients: number; maxSubject: number; maxMessage: number } }
export const usePurchaseEmailDefaults = (id: number | null) =>
  useQuery({ queryKey: [...purchaseInvoiceKeys.all, "email", id] as const, queryFn: () => apiRequest<PurchaseEmailDefaults>(`/purchase-invoices/${id}/email`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, retry: false });
export function useSendPurchaseInvoiceEmail() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; to: string[]; subject: string; message: string }) =>
      apiRequest<{ sent: number; simulated: boolean }>(`/purchase-invoices/${v.id}/email`, { method: "POST", body: JSON.stringify({ to: v.to, subject: v.subject, message: v.message }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: purchaseInvoiceKeys.all }); },
  });
}
