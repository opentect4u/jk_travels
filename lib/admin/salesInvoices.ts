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
  /** The cities saved on each division's addresses (customer > division > address > city). */
  divisionCities: { divisionId: number; cityId: number }[];
  from: string; to: string; invoiceDate: string;
  gstPresets: { key: string; label: string; taxes: [string, number][] }[];
  /** An address in this state is taxed CGST + SGST; any other state IGST. */
  homeState: string;
  limits: { maxRows: number; maxBookings: number; maxExtraRows: number; maxAmount: number; maxQty: number; maxLength: { description: number; poNumber: number; notes: number } };
}
/**
 * The cities a filter offers: the ones tagged on the addresses of the chosen division; of every division of the chosen customer when no division is chosen;
 * of all divisions when nothing is chosen.
 */
export function cityChoices(o: InvoiceOptions, customerId: string, divisionId: string): { value: string; label: string }[] {
  const divisions = new Set(o.divisions.filter((d) => (!customerId || String(d.customerId) === customerId) && (!divisionId || String(d.id) === divisionId)).map((d) => d.id));
  const ids = new Set(o.divisionCities.filter((c) => divisions.has(c.divisionId)).map((c) => c.cityId));
  return o.cities.filter((c) => ids.has(c.id)).map((c) => ({ value: String(c.id), label: c.label }));
}
export const useInvoiceOptions = () =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "options"] as const, queryFn: () => apiRequest<InvoiceOptions>("/sales-invoices/options"), staleTime: 60_000, refetchOnWindowFocus: false });

export interface DivisionLists { guests: { id: number; name: string; phone: string }[]; groups: { id: number; label: string }[]; addresses: Address[]; customer: { name: string; division: string; phone: string } }
export const useInvoiceDivision = (divisionId: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "division", divisionId] as const, queryFn: () => apiRequest<DivisionLists>(`/sales-invoices/division/${divisionId}`), enabled: divisionId !== null, staleTime: 60_000, refetchOnWindowFocus: false });

export interface Filters { billingFrom: string; customerId: string; divisionId: string; cityId: string; groupId: string; guestId: string; from: string; to: string }
export interface Guest { name: string; phone: string | null; email: string | null; externalId: string | null }
export interface BookingRow {
  id: number; bookingNo: string; startDate: string; endDate: string; startTime: string | null; endTime: string | null;
  usageDay: number; usageHr: number; usageMin: number; usageKm: number;
  customer: string; division: string; personName: string | null; personPhone: string | null; personEmail: string | null; personExternalId: string | null;
  guests: Guest[]; city: string | null; vehicleNo: string | null; usedVehicleType: string | null; billingVehicleType: string | null; dutyType: string | null; total: number;
  /** The live invoice the booking is on (null = not billed). Only a search made for an invoice being edited lists billed bookings. */
  onInvoice: { id: number; no: string; paid: boolean } | null;
  /** Edit mode: the booking is on the invoice being edited. */
  own?: boolean;
}
export interface SearchResult { rows: BookingRow[]; capped: boolean; max: number }

const query = (f: Filters) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p.toString();
};
/** Runs only when `submitted` is set (the Search button): the filters used for that search. */
export const useInvoiceSearch = (submitted: Filters | null, invoiceId?: number) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "search", submitted, invoiceId ?? 0] as const, queryFn: () => apiRequest<SearchResult>(`/sales-invoices/search?${query(submitted as Filters)}${invoiceId ? `&invoiceId=${invoiceId}` : ""}`), enabled: submitted !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

// ---- the invoice being made -------------------------------------------------------------------------------------------------------------
export interface Address { id: number; address: string; gstin: string | null; pan: string | null; gstApplicable: string; stateId: number; state: string | null; cityId: number; city: string | null }
export interface BlockRow { key: string; label: string; unit: string; mode: "rateQty" | "amount"; rate?: number; qty?: number; amount: number; sign: 1 | -1 }
export interface BookingBlock {
  id: number; bookingNo: string; salesId?: number; dutyTotal: number; rowsTotal: number; matchesDuty: boolean; taxable: boolean; rows: BlockRow[];
  detail: { remarks?: string; bookingNo: string; guests: string; guestOptions: string[]; date: string; vehicleNo: string; vehicleType: string; dutyType: string; city: string; usage: string };
}
/** B2B = billed to the customer's division; B2C = billed to a guest (name, reporting address, phone, PAN, GSTIN typed on the invoice). */
export type InvoiceType = "B2B" | "B2C";
export interface BillGuest { name: string; address: string; phone: string; pan: string; gstin: string }
export const UNREGISTERED = "Un-Registered";
/** The guest block as the screen shows it: an empty PAN / GSTIN reads "Un-Registered". */
export const showGuest = (g: BillGuest): BillGuest => ({ ...g, pan: g.pan || UNREGISTERED, gstin: g.gstin || UNREGISTERED });
export interface InvoiceDraft {
  header: {
    invoiceType: InvoiceType; guest: BillGuest | null;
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
export type ExtraKind = "custom" | "note" | "discount" | "surcharge" | "tax" | "credit" | "debit" | "advance" | "tds";
export interface Extra {
  uid: string; kind: ExtraKind; description: string;
  rate: string; qty: string; taxable: boolean; // custom
  mode: "amount" | "percent"; value: string; // discount, surcharge, credit, debit, advance
  percent: string; // tax
  /** An automatic row (the taxes): it cannot be typed over or deleted. */
  auto?: boolean;
}
export interface SavePayload extends Filters {
  invoiceType: InvoiceType; guest?: BillGuest;
  /** Editing only: the BILL TO company and division (the bookings keep their own customer). */
  billCustomerId?: number; billDivisionId?: number;
  addressId: number; invoiceDate: string; dueDate: string; periodFrom: string; periodTo: string; poNumber: string; notes: string;
  bookings: { id: number; taxable: boolean; guestName?: string; rows: Record<string, { rate?: number | string; qty?: number | string; amount?: number | string }> }[];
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

// ---- a saved invoice (view / print) ---------------------------------------------------------------------------------------------------
export interface InvoiceLineRow {
  sr: number | null; kind: ExtraKind | "booking" | "extra"; key: string; description: string; rate: number | null; qty: number | null; unit: string; percent: number | null; amount: number; taxable: boolean;
  detail: { remarks?: string; bookingNo: string; guests: string; date: string; vehicleNo: string; vehicleType: string; dutyType: string; city: string; usage: string } | null;
}
export interface SavedInvoiceView {
  id: number; invoiceNo: string; billingFrom: string; billingLabel: string; billingName: string; invoiceDate: string; dueDate: string | null; periodFrom: string | null; periodTo: string | null; poNumber: string; notes: string; status: string;
  billName: string; billDivision: string; billAddress: string; billPhone: string; billPan: string; billGstin: string; invoiceType?: InvoiceType; gstApplicable?: boolean;
  taxable: number; nonTaxable: number; discount: number; surcharge: number; tax: number; notesTotal: number; advance: number; roundOff: number; total: number; payable: number;
  branchName: string | null; branchAddress: string | null; branchPhone: string | null; branchEmail: string | null; branchGstin: string | null; branchPan: string | null;
  billState: string | null; billStateCode: number | null;
  company: { name: string; address: string; phones: string; email: string; gstin: string; pan: string; sac: string; note: string; bank: { name: string; branch: string; type: string; holder: string; number: string; ifsc: string } } | null;
  lines: InvoiceLineRow[];
}
export const useSavedInvoice = (id: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "view", id] as const, queryFn: () => apiRequest<SavedInvoiceView>(`/sales-invoices/${id}`), enabled: id !== null, staleTime: 30_000, refetchOnWindowFocus: false });

// ---- the invoice list (Unpaid / Paid / Cancelled / All) -----------------------------------------------------------------------------------
export type InvoiceStage = "unpaid" | "paid" | "cancelled" | "all";
export interface InvoiceListRow {
  id: number; invoiceNo: string; billingFrom: string; billingLabel: string; status: "1" | "0"; invoiceType: InvoiceType; customer: string; division: string; gstin: string; city: string | null;
  invoiceDate: string; dueDate: string | null; taxable: number; tax: number; total: number; payable: number; received: number; balance: number; settled: boolean; settlementNo: string | null; bookings: number; cancelledAt: string | null; cancelledBy: string | null;
}
export interface InvoiceListSums { taxable: number; tax: number; amount: number; received: number; balance: number }

/** Cancel a live invoice: its bookings go back to Unbilled. */
export function useCancelInvoice() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number; invoiceNo: string; bookings: number }>(`/sales-invoices/${v.id}/cancel`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "sales-duties"] }); void qc.invalidateQueries({ queryKey: ["admin", "sales-invoice-list"] }); void qc.invalidateQueries({ queryKey: salesInvoiceKeys.all }); },
  });
}

// ---- the list actions: activity, PDF, email, edit details, attachments -------------------------------------------------------------------------
const refreshList = (qc: ReturnType<typeof useQueryClient>) => { void qc.invalidateQueries({ queryKey: ["admin", "sales-invoice-list"] }); void qc.invalidateQueries({ queryKey: salesInvoiceKeys.all }); };

export interface InvoiceActivityRow { activity: string; at: string; by: string | null }
export const useInvoiceActivity = (id: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "activity", id] as const, queryFn: () => apiRequest<{ invoiceNo: string; rows: InvoiceActivityRow[] }>(`/sales-invoices/${id}/activity`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** Downloads the invoice as a PDF file (fetched with the session cookie, saved through a temporary link). */
export async function downloadInvoicePdf(id: number, invoiceNo: string) {
  const res = await fetch(`/api/sales-invoices/${id}/pdf`);
  if (!res.ok) throw new Error(res.status === 403 ? "You are not allowed to download this invoice." : "The PDF could not be made. Please try again.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `${invoiceNo}.pdf`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface EmailDefaults { invoiceNo: string; to: string[]; subject: string; message: string; limits: { maxRecipients: number; maxSubject: number; maxMessage: number } }
export const useEmailDefaults = (id: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "email", id] as const, queryFn: () => apiRequest<EmailDefaults>(`/sales-invoices/${id}/email`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useSendInvoiceEmail() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; to: string[]; subject: string; message: string }) =>
      apiRequest<{ sent: number; simulated: boolean }>(`/sales-invoices/${v.id}/email`, { method: "POST", body: JSON.stringify({ to: v.to, subject: v.subject, message: v.message }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refreshList(qc),
  });
}

/** Everything the Add screen needs to open a saved invoice for editing (backend: GET /sales-invoices/:id/edit). */
export interface EditData {
  invoiceType: InvoiceType; invoiceNo: string; bookingIds: number[]; filters: Filters;
  meta: { addressId: number; invoiceDate: string; dueDate: string; periodFrom: string; periodTo: string; poNumber: string };
  billTo: { customerId: number; divisionId: number };
  notes: string; draft: InvoiceDraft; edits: Record<number, Record<string, { rate?: string; qty?: string; amount?: string }>>; guestNames: Record<number, string>; extras: Omit<Extra, "uid">[];
}
export const useEditData = (id: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "edit", id] as const, queryFn: () => apiRequest<EditData>(`/sales-invoices/${id}/edit`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });

/** The rows of the bookings chosen for an invoice being edited (its own and unbilled ones). */
export function useEditPreview(id: number) {
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: { bookingIds: number[] }) => apiRequest<InvoiceDraft>(`/sales-invoices/${id}/edit-preview`, { method: "POST", body: JSON.stringify({ bookingIds: v.bookingIds }), headers: { "X-CSRF-Token": await csrf() } }),
  });
}

/** Saves an edited invoice (same number; bookings may be added or taken off). */
export function useUpdateInvoice(id: number) {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SavePayload) => apiRequest<SavedInvoice>(`/sales-invoices/${id}/update`, { method: "POST", body: JSON.stringify({ ...v, ...numbers(v) }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "sales-duties"] }); refreshList(qc); },
  });
}

export interface InvoiceAttachment { id: number; title: string; fileName: string; at: string; by: string | null }
export interface AttachmentList { invoiceNo: string; status: string; max: number; rows: InvoiceAttachment[] }
export const useInvoiceAttachments = (id: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "attachments", id] as const, queryFn: () => apiRequest<AttachmentList>(`/sales-invoices/${id}/attachments`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useAddAttachment() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; title: string; file: File }) => {
      const form = new FormData();
      form.append("title", v.title);
      form.append("file", v.file);
      return apiRequest<{ id: number }>(`/sales-invoices/${v.id}/attachments`, { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: salesInvoiceKeys.all }),
  });
}
export function useRemoveAttachment() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; attachmentId: number }) => apiRequest<{ id: number }>(`/sales-invoices/${v.id}/attachments/${v.attachmentId}/remove`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: salesInvoiceKeys.all }),
  });
}
/** One attachment as a Blob (fetched with the session cookie), opened in a new tab. */
export async function openInvoiceAttachment(id: number, attachmentId: number) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const res = await fetch(`/api/sales-invoices/${id}/attachments/${attachmentId}/file`);
    if (!res.ok) throw new Error("The file could not be opened.");
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

// ---- Dispatch / Track ------------------------------------------------------------------------------------------------------------------
export type DispatchStatus = "NOT_DISPATCHED" | "DISPATCHED" | "IN_TRANSIT" | "DELIVERED" | "RETURNED";
export interface DispatchEvent { id: number; type: Exclude<DispatchStatus, "NOT_DISPATCHED">; date: string; mode: string; courier: string; trackingNo: string; person: string; remarks: string; at: string; by: string | null }
export interface TrackData { invoiceNo: string; invoiceDate: string; live: boolean; status: DispatchStatus; events: DispatchEvent[]; next: ("DISPATCH" | "IN_TRANSIT" | "DELIVERED" | "RETURNED")[]; modes: string[] }
export const useInvoiceTrack = (id: number | null) =>
  useQuery({ queryKey: [...salesInvoiceKeys.all, "track", id] as const, queryFn: () => apiRequest<TrackData>(`/sales-invoices/${id}/track`), enabled: id !== null, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useDispatchInvoice() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; date: string; mode: string; courier: string; trackingNo: string; person: string; remarks: string }) =>
      apiRequest<{ id: number }>(`/sales-invoices/${v.id}/dispatch`, { method: "POST", body: JSON.stringify(v), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refreshList(qc),
  });
}
export function useTrackUpdate() {
  const csrf = useCsrfToken();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; status: string; date: string; person: string; remarks: string }) =>
      apiRequest<{ id: number }>(`/sales-invoices/${v.id}/track`, { method: "POST", body: JSON.stringify(v), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => refreshList(qc),
  });
}
