"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** A booking group (event) with its booking person (GET /group-bookings). */
export interface Group {
  id: number; groupName: string;
  branchId: number; customerId: number; divisionId: number; customer: string; division: string;
  personId: number; personName: string; personPhone: string; personEmail: string; personExternalId: string;
  fromDate: string; toDate: string; createdOn: string; remarks: string;
  /** All bookings of the group / the ones not cancelled. */
  bookingCount: number; liveCount: number;
  /** "1" active, "2" cancelled (read-only). */
  groupStatus: string;
}
export interface GroupBody { divisionId: number; customerId: number; groupName: string; remarks: string; person: { id: number | null; name: string; phone: string; email: string; externalId: string } }

/** One row of the uploaded sheet, checked exactly as New Booking would check it (nothing is saved by the preview). */
export interface PreviewRow {
  rowNo: number; ok: boolean; warnings?: string[]; problems: string[];
  /** The New Booking request of the row: sent back as it is when the row is uploaded. */
  payload: Record<string, unknown>;
  bookings: { startDate: string; endDate: string }[];
  price: { basicRate: number; minHr: number; minKm: number; extraHrRate: number; extraKmRate: number } | null;
  summary: { guests: string; startDate: string; endDate: string; reportingTime: string; city: string; vehicleType: string; dutyType: string; reportingAddress: string; dropAddress: string; remarks: string };
}
export interface PreviewResult { group: Group; rows: PreviewRow[]; valid: number }
export interface UploadResult {
  created: { rowNo: number; bookings: { id: number; bookingNo: string; startDate: string; endDate: string }[] }[];
  failed: { rowNo: number; problems: string[] }[];
}

export const groupKeys = { all: ["admin", "group-bookings"] as const };

/** The date frame of the group table (groups CREATED in it) and the limits of the edit dialog. */
export interface GroupOptions { today: string; from: string; to: string; maxRangeDays: number; maxLength: { groupName: number; remarks: number; cancelReason: number }; /** Every group of the caller, for the Group filter. */ groups: { id: number; label: string; divisionId: number }[] }
export const useGroupOptions = () =>
  useQuery({ queryKey: [...groupKeys.all, "options"] as const, queryFn: () => apiRequest<GroupOptions>("/group-bookings/options"), staleTime: 60_000, refetchOnWindowFocus: false });
/** One booking of a group (or a free booking that could be added to it). */
export interface GroupBookingRow { id: number; bookingNo: string; status: string; cancel: string; startDate: string; endDate: string; city: string | null; guests: string }
export interface GroupEditBody { groupName: string; remarks: string; person: GroupBody["person"] }
export const fetchGroup = (id: number) => apiRequest<Group>(`/group-bookings/${id}`);
/** The Excel template of a group (a normal GET: the browser downloads it with the session cookie). */
export const templateUrl = (id: number) => `/api/group-bookings/${id}/template`;

export function useCreateGroup() {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: GroupBody) => apiRequest<{ id: number }>("/group-bookings", { method: "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: groupKeys.all }),
  });
}

export function usePreviewSheet() {
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async ({ id, file }: { id: number; file: File }) => {
      const form = new FormData();
      form.append("file", file);
      return apiRequest<PreviewResult>(`/group-bookings/${id}/preview`, { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
    },
  });
}

export function useUploadRows() {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async ({ id, rows }: { id: number; rows: { rowNo: number; payload: Record<string, unknown> }[] }) =>
      apiRequest<UploadResult>(`/group-bookings/${id}/upload`, { method: "POST", body: JSON.stringify({ rows }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: groupKeys.all }); void qc.invalidateQueries({ queryKey: ["admin", "upcoming-bookings"] }); },
  });
}

const post = async <T,>(csrf: () => Promise<string>, url: string, body: unknown, method = "POST") =>
  apiRequest<T>(url, { method, body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } });
const refreshAll = (qc: ReturnType<typeof useQueryClient>) => { void qc.invalidateQueries({ queryKey: groupKeys.all }); void qc.invalidateQueries({ queryKey: ["admin", "upcoming-bookings"] }); };

export function useUpdateGroup() {
  const qc = useQueryClient(); const csrf = useCsrfToken();
  return useMutation({ mutationFn: ({ id, body }: { id: number; body: GroupEditBody }) => post<{ id: number }>(csrf, `/group-bookings/${id}`, body, "PUT"), onSuccess: () => refreshAll(qc) });
}
export function useCancelGroup() {
  const qc = useQueryClient(); const csrf = useCsrfToken();
  return useMutation({ mutationFn: ({ id, reason, mode }: { id: number; reason: string; mode: "all" | "group" }) => post<{ mode: string; cancelled: number; skipped: number; detached: number }>(csrf, `/group-bookings/${id}/cancel`, { reason, mode }), onSuccess: () => refreshAll(qc) });
}

/** A booking of the group that can be sent to a supplier, with what the supplier needs. */
export interface SupplierBooking { id: number; bookingNo: string; startDate: string; endDate: string; reportingTime: string | null; city: string | null; vehicleType: string | null; guests: string }
export interface SupplierChoice { id: number; name: string; owner: string | null; phone: string | null; cities: string | null }
export const useSupplierBookings = (id: number) =>
  useQuery({ queryKey: [...groupKeys.all, "supplier-bookings", id] as const, queryFn: () => apiRequest<{ bookings: SupplierBooking[]; others: number; suppliers: SupplierChoice[] }>(`/group-bookings/${id}/supplier-bookings`), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
export function useAllotGroupToSupplier() {
  const qc = useQueryClient(); const csrf = useCsrfToken();
  return useMutation({
    mutationFn: ({ id, supplierId }: { id: number; supplierId: number }) => post<{ allotted: number; supplier: string }>(csrf, `/group-bookings/${id}/allot-supplier`, { supplierId }),
    onSuccess: () => { refreshAll(qc); void qc.invalidateQueries({ queryKey: ["admin"] }); },
  });
}
/** The Excel sheet of the bookings for the supplier. */
export const supplierExcelUrl = (id: number) => `/api/group-bookings/${id}/supplier-excel`;
/** The bookings of a group; with `search` (even empty) also the free bookings of its division that could be added. */
export const useGroupBookings = (id: number, search: string | null) =>
  useQuery({
    queryKey: [...groupKeys.all, "bookings", id, search] as const,
    queryFn: () => apiRequest<{ bookings: GroupBookingRow[]; candidates: GroupBookingRow[] }>(`/group-bookings/${id}/bookings${search === null ? "" : `?${new URLSearchParams({ q: search })}`}`),
    staleTime: 0, refetchOnWindowFocus: false,
  });
export function useAddGroupBookings() {
  const qc = useQueryClient(); const csrf = useCsrfToken();
  return useMutation({ mutationFn: ({ id, ids }: { id: number; ids: number[] }) => post<{ added: number; skipped: number }>(csrf, `/group-bookings/${id}/add-bookings`, { ids }), onSuccess: () => refreshAll(qc) });
}
export function useRemoveGroupBookings() {
  const qc = useQueryClient(); const csrf = useCsrfToken();
  return useMutation({ mutationFn: ({ id, ids }: { id: number; ids: number[] }) => post<{ removed: number }>(csrf, `/group-bookings/${id}/remove-bookings`, { ids }), onSuccess: () => refreshAll(qc) });
}
