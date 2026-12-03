"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

/** The colour code of a row: leaves within 2 hours = soon (yellow), dispatch time passed = late (red). */
export type DispatchAlert = "none" | "soon" | "late";

export interface BookingLabel { id: number; name: string; color: string }

/** One row of the upcoming list (GET /booking-list). */
export interface UpcomingRow {
  id: number;
  bookingNo: string;
  /** "1" confirmed, "2" unconfirmed */
  bookingType: string;
  /** "2" Booked, "3" Allotted */
  status: string;
  startDate: string;
  endDate: string;
  reportingTime: string | null;
  dropTime: string | null;
  /** "YYYY-MM-DD HH:mm": when the car has to leave the garage. */
  dispatchAt: string | null;
  customer: string;
  division: string;
  branch: string | null;
  personName: string;
  personPhone: string;
  city: string | null;
  vehicleType: string | null;
  duty: string | null;
  supplier: string | null;
  groupName: string | null;
  guestName: string | null;
  guestCount: number;
  carNo: string | null;
  driverName: string | null;
  driverPhone: string | null;
  labels: BookingLabel[];
  alert: DispatchAlert;
}

export interface BookingGuest { id: number; masterId: number; name: string; phone: string | null; email: string | null; externalId: string | null }

/** The whole booking (GET /booking-list/:id). */
export interface BookingDetail extends UpcomingRow {
  branchId: number; customerId: number; divisionId: number; personId: number; personExternalId: string | null; personEmail: string | null;
  cityId: number; vehicleTypeId: number; dutyTypeId: number;
  garageBefore: string | null; dispatchCity: string | null;
  reportingAddress: string; dropAddress: string; shortReportingAddress: string; flightTrainNumber: string; billTo: string;
  minHr: string; minKm: string; basicRate: string; extraHrRate: string; extraKmRate: string;
  remarks: string; operatorNotes: string; cancellationReason: string; createdAt: string; createdBy: string | null;
  guests: BookingGuest[];
  activity: { text: string; by: string | null; at: string }[];
  documentCount: number;
}

export interface IdLabel { id: number; label: string }

export interface UpcomingOptions {
  divisions: { id: number; name: string; customerId: number; customerName: string; branchId: number; branchName: string | null }[];
  suppliers: IdLabel[];
  groups: (IdLabel & { divisionId: number })[];
  cities: IdLabel[];
  vehicleTypes: IdLabel[];
  labels: (IdLabel & { color: string })[];
  statuses: { value: string; label: string }[];
  from: string;
  to: string;
  maxRangeDays: number;
  soonMinutes: number;
  refreshSeconds: number;
  maxGuests: number;
  phoneDigits: { min: number; max: number };
  maxLength: { guestName: number; email: number; externalId: number; remarks: number; cancelReason: number; placard: number };
  showBranch: boolean;
}

export const upcomingKeys = {
  all: ["admin", "upcoming-bookings"] as const,
  options: ["admin", "upcoming-bookings", "options"] as const,
  detail: (id: number) => ["admin", "upcoming-bookings", "detail", id] as const,
};

export const useUpcomingOptions = () =>
  useQuery({ queryKey: upcomingKeys.options, queryFn: () => apiRequest<UpcomingOptions>("/booking-list/form-options"), staleTime: 60_000, refetchOnWindowFocus: false });

/** The full booking for the View / Print dialogs; always fresh when the dialog opens. */
export const useBookingDetail = (id: number | null) =>
  useQuery({ queryKey: upcomingKeys.detail(id ?? 0), queryFn: () => apiRequest<BookingDetail>(`/booking-list/${id}`), enabled: id !== null, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

type Request = { path: string; method: "POST" | "PUT" | "DELETE"; body?: unknown };
type Made = { id: number; bookingNo: string; startDate: string; endDate: string };

/** One mutation hook for every row action: sends the request with the CSRF token, then refreshes the list and any open booking. */
function useAction<V, T = { id: number }>(build: (input: V) => Request) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (input: V) => {
      const r = build(input);
      return apiRequest<T>(`/booking-list${r.path}`, { method: r.method, body: r.body === undefined ? undefined : JSON.stringify(r.body), headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: upcomingKeys.all }),
  });
}

export const useSetLabels = () => useAction((v: { id: number; labelIds: number[] }) => ({ path: `/${v.id}/labels`, method: "PUT", body: { labelIds: v.labelIds } }));
export const useSetRemarks = () => useAction((v: { id: number; remarks: string; operatorNotes: string }) => ({ path: `/${v.id}/remarks`, method: "PUT", body: { remarks: v.remarks, operatorNotes: v.operatorNotes } }));
export const useCancelBooking = () => useAction((v: { id: number; reason: string }) => ({ path: `/${v.id}/cancel`, method: "POST", body: { reason: v.reason } }));
export const useAddGuest = () => useAction((v: { id: number; name: string; phone: string; email: string; externalId: string }) => ({ path: `/${v.id}/guests`, method: "POST", body: { name: v.name, phone: v.phone, email: v.email, externalId: v.externalId } }));
export const useRemoveGuest = () => useAction((v: { id: number; guestId: number }) => ({ path: `/${v.id}/guests/${v.guestId}`, method: "DELETE" }));
export const useCloneBooking = () => useAction<{ id: number; startDate: string; endDate: string }, { bookings: Made[] }>((v) => ({ path: `/${v.id}/clone`, method: "POST", body: { startDate: v.startDate, endDate: v.endDate } }));
export const useRecordPrint = () => useAction((v: { id: number; kind: "duty-slip" | "placard" }) => ({ path: `/${v.id}/${v.kind}`, method: "POST", body: {} }));
