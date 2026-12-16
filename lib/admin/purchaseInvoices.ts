"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** Operations > Purchase - Invoice > Add Purchase Invoice (backend: services/purchaseInvoice.service.js). */
export const purchaseInvoiceKeys = { all: ["admin", "purchase-invoices"] as const };

export interface PurchaseOptions {
  suppliers: { id: number; name: string; owner: string | null; phone: string | null; branchId: number }[];
  today: string; homeStateCode: number;
  limits: { maxRows: number; maxBookings: number; maxAmount: number; supplierInvoiceNo: number };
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
export const usePurchaseSearch = (v: { supplierId: string; cityId: string } | null) =>
  useQuery({ queryKey: [...purchaseInvoiceKeys.all, "search", v] as const, queryFn: () => apiRequest<PurchaseSearch>(`/purchase-invoices/search?${new URLSearchParams(v ?? {}).toString()}`), enabled: v !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

export interface SavedPurchaseInvoice { id: number; invoiceNo: string; total: number; payable: number; tds: number; bookings: number }
export function useSavePurchaseInvoice() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { supplierId: string; cityId: string; bookingIds: number[]; discount: string; supplierInvoiceNo: string; supplierInvoiceDate: string; file: File | null }) => {
      const form = new FormData();
      form.append("supplierId", v.supplierId); form.append("cityId", v.cityId); form.append("bookingIds", JSON.stringify(v.bookingIds)); form.append("discount", v.discount);
      form.append("supplierInvoiceNo", v.supplierInvoiceNo); form.append("supplierInvoiceDate", v.supplierInvoiceDate);
      if (v.file) form.append("attachment", v.file);
      return apiRequest<SavedPurchaseInvoice>("/purchase-invoices", { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "purchase-duties"] }); void qc.invalidateQueries({ queryKey: ["admin", "sales-duties"] }); void qc.invalidateQueries({ queryKey: purchaseInvoiceKeys.all }); },
  });
}
