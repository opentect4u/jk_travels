"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** A booking group (event) with its booking person (GET /group-bookings). */
export interface Group {
  id: number; groupName: string; eventName: string;
  branchId: number; customerId: number; divisionId: number; customer: string; division: string;
  personId: number; personName: string; personPhone: string; personEmail: string; personExternalId: string;
  fromDate: string; toDate: string; createdOn: string; bookingCount: number;
}
export interface GroupBody { divisionId: number; customerId: number; groupName: string; eventName: string; person: { id: number | null; name: string; phone: string; email: string; externalId: string } }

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

export const useGroups = (q: string, enabled: boolean) =>
  useQuery({ queryKey: [...groupKeys.all, "list", q] as const, queryFn: () => apiRequest<{ groups: Group[] }>(`/group-bookings?${new URLSearchParams({ q })}`).then((r) => r.groups), enabled, staleTime: 10_000, refetchOnWindowFocus: false });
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
