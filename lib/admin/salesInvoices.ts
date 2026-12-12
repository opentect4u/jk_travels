"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** Operations > Sales - Invoice > Add Sales Invoice (backend: services/salesInvoice.service.js). */
export const salesInvoiceKeys = { all: ["admin", "sales-invoices"] as const };

export interface DivisionOption { id: number; name: string; customerId: number; customerName: string; branchId: number; branchName: string | null }
export interface InvoiceOptions {
  billingFrom: { value: string; label: string; code: string }[];
  divisions: DivisionOption[];
  cities: { id: number; label: string }[];
  from: string; to: string; invoiceDate: string;
  gstPresets: { key: string; label: string; taxes: [string, number][] }[];
  limits: { maxRows: number; maxBookings: number; maxExtraRows: number; maxAmount: number; maxQty: number; maxLength: { description: number; poNumber: number; notes: number } };
}
export const useInvoiceOptions = () =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "options"] as const, queryFn: () => apiRequest<InvoiceOptions>("/sales-invoices/options"), staleTime: 60_000, refetchOnWindowFocus: false });

export interface DivisionLists { guests: { id: number; name: string; phone: string }[]; groups: { id: number; label: string }[] }
export const useInvoiceDivision = (divisionId: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "division", divisionId] as const, queryFn: () => apiRequest<DivisionLists>(`/sales-invoices/division/${divisionId}`), enabled: divisionId !== null, staleTime: 60_000, refetchOnWindowFocus: false });

export interface Filters { billingFrom: string; customerId: string; divisionId: string; cityId: string; groupId: string; guestId: string; from: string; to: string }
export interface Guest { name: string; phone: string | null; email: string | null; externalId: string | null }
export interface BookingRow {
  id: number; bookingNo: string; startDate: string; endDate: string; startTime: string | null; endTime: string | null;
  usageDay: number; usageHr: number; usageMin: number; usageKm: number;
  customer: string; division: string; personName: string | null; personPhone: string | null; personEmail: string | null; personExternalId: string | null;
  guests: Guest[]; city: string | null; vehicleNo: string | null; usedVehicleType: string | null; billingVehicleType: string | null; dutyType: string | null; total: number;
}
export interface SearchResult { rows: BookingRow[]; capped: boolean; max: number }

const query = (f: Filters) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p.toString();
};
/** Runs only when `submitted` is set (the Search button): the filters used for that search. */
export const useInvoiceSearch = (submitted: Filters | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "search", submitted] as const, queryFn: () => apiRequest<SearchResult>(`/sales-invoices/search?${query(submitted as Filters)}`), enabled: submitted !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

// ---- the invoice being made -------------------------------------------------------------------------------------------------------------
export interface Address { id: number; address: string; gstin: string | null; pan: string | null; gstApplicable: string; stateId: number; state: string | null; cityId: number; city: string | null }
export interface BlockRow { key: string; label: string; unit: string; mode: "rateQty" | "amount"; rate?: number; qty?: number; amount: number; sign: 1 | -1 }
export interface BookingBlock {
  id: number; bookingNo: string; salesId: number; dutyTotal: number; rowsTotal: number; matchesDuty: boolean; taxable: boolean; rows: BlockRow[];
  detail: { bookingNo: string; guests: string; date: string; vehicleNo: string; vehicleType: string; dutyType: string; city: string; usage: string };
}
export interface InvoiceDraft {
  header: {
    customer: { name: string; division: string; phone: string }; addresses: Address[]; addressId: number; billing: { value: string; code: string; label: string };
    invoiceNo: string; invoiceDate: string; periodFrom: string; periodTo: string;
  };
  blocks: BookingBlock[];
}
export function useInvoiceDraft() {
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: { filters: Filters; bookingIds: number[] }) =>
      apiRequest<InvoiceDraft>("/sales-invoices/preview", { method: "POST", body: JSON.stringify({ ...numbers(v.filters), bookingIds: v.bookingIds }), headers: { "X-CSRF-Token": await csrf() } }),
  });
}

/** The extra rows the user adds under the bookings. */
export type ExtraKind = "custom" | "note" | "discount" | "surcharge" | "tax" | "credit" | "debit" | "advance";
export interface Extra {
  uid: string; kind: ExtraKind; description: string;
  rate: string; qty: string; taxable: boolean; // custom
  mode: "amount" | "percent"; value: string; // discount, surcharge, credit, debit, advance
  percent: string; // tax
}
export interface SavePayload extends Filters {
  addressId: number; invoiceDate: string; dueDate: string; periodFrom: string; periodTo: string; poNumber: string; notes: string;
  bookings: { id: number; taxable: boolean; rows: Record<string, { rate?: number | string; qty?: number | string; amount?: number | string }> }[];
  extras: Omit<Extra, "uid">[];
}
const numbers = (f: Filters) => ({ ...f, customerId: Number(f.customerId), divisionId: Number(f.divisionId), cityId: Number(f.cityId), groupId: Number(f.groupId) || 0, guestId: Number(f.guestId) || 0 });
export interface SavedInvoice { id: number; invoiceNo: string; total: number; payable: number; bookings: number }
export function useSaveInvoice() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SavePayload) => apiRequest<SavedInvoice>("/sales-invoices", { method: "POST", body: JSON.stringify({ ...v, ...numbers(v) }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "sales-duties"] }); void qc.invalidateQueries({ queryKey: salesInvoiceKeys.all }); },
  });
}
