"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { IdLabel, PriceResult } from "./bookings";

/** What the Edit Booking page shows: the saved booking (rates as numbers) and the lists of its form (GET /booking-list/:id/edit). */
export interface EditableBooking {
  id: number; bookingNo: string; status: string; bookingType: string; divisionId: number; customer: string; division: string; personName: string; personPhone: string; guests: string[];
  startDate: string; endDate: string; reportingTimeId: number; dropTimeId: number; garageBeforeId: number; cityId: number; vehicleTypeId: number; dutyTypeId: number; billTo: string;
  reportingAddress: string; dropAddress: string; flightTrainNumber: string; remarks: string; operatorNotes: string;
  minHr: number; minKm: number; basicRate: number; extraHrRate: number; extraKmRate: number;
  overTimePerHour: number; outstationAllowance: number; outstationOvernightAllowance: number; sundayAllowance: number; earlyStartAllowance: number; earlyStartTime: string | null;
  nightAllowance: number; nightAllowanceTime: string | null; extraDutyAllowance: number; driverDailyAllowance: number;
  customerId: number; labelIds: number[]; person: { name: string; phone: string; email: string; externalId: string };
  /** The guest lines of the booking; `id` = the guest master row (0 = none), `rowId` = this booking's line. */
  guestRows: { rowId: number; id: number; name: string; phone: string; email: string; externalId: string }[];
}
export interface EditOptions {
  reportingTimes: IdLabel[]; dropTimes: IdLabel[]; garageTimes: IdLabel[]; cities: IdLabel[]; vehicleTypes: IdLabel[]; dutyTypes: (IdLabel & { categoryId: number; minHr: number; minKm: number })[];
  billTo: { value: string; label: string }[]; rateInput: { max: number; decimals: number }; maxDays: number;
  maxLength: { address: number; flightTrain: number; remarks: number };
}

export const bookingEditKeys = { one: (id: number | null) => ["admin", "booking-edit", id] as const };

/** The half-edited form is never overwritten by a refetch (no stale refetching). */
export const useEditableBooking = (id: number | null) =>
  useQuery({ queryKey: bookingEditKeys.one(id), queryFn: () => apiRequest<{ booking: EditableBooking; options: EditOptions }>(`/booking-list/${id}/edit`), enabled: id !== null, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false, retry: false });

export const fetchEditPrice = (id: number, p: { date: string; cityId: string; vehicleTypeId: string; dutyTypeId: string }) =>
  apiRequest<PriceResult>(`/booking-list/${id}/edit/price?${new URLSearchParams(p).toString()}`);

export function useSaveBookingEdit(id: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: unknown) => apiRequest<{ id: number; bookingNo: string }>(`/booking-list/${id}/edit`, { method: "PUT", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
  });
}
