"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

export interface IdLabel { id: number; label: string }

/** Everything the New Booking form needs (GET /bookings/form-options). */
export interface BookingFormOptions {
  divisions: { id: number; name: string; customerId: number; customerName: string; branchId: number; branchName: string | null }[];
  /** Global mode: show the branch next to each customer, because the same customer name can exist in several branches. */
  showBranch: boolean;
  reportingTimes: IdLabel[];
  dropTimes: IdLabel[];
  garageTimes: IdLabel[];
  cities: IdLabel[];
  /** City, vehicle type and duty type: every active master value, independent of customer / division. */
  vehicleTypes: IdLabel[];
  dutyTypes: (IdLabel & { categoryId: number; minHr: number; minKm: number })[];
  rateInput: { max: number; decimals: number };
  labels: IdLabel[];
  defaultDropTimeId: number | null;
  billTo: { value: string; label: string }[];
  bookingTypes: { value: string; label: string }[];
  startDate: { min: string; max: string; today: string };
  maxDays: number;
  maxGuests: number;
  onePerDayCategoryIds: number[];
  phoneDigits: { min: number; max: number };
  maxLength: { personName: number; guestName: number; email: number; externalId: number; address: number; shortAddress: number; flightTrain: number; remarks: number };
  documents: { max: number; extensions: string[]; maxBytes: number };
}

/** City > vehicle type > duty type the division has an applicable rate for, on one date. */
export interface RateOptions {
  agreement: { id: number; fromDate: string; toDate: string } | null;
  cities: { id: number; name: string; vehicles: { id: number; name: string; duties: { id: number; name: string; categoryId: number }[] }[] }[];
}

/** `found: false` = the division has no rate for the choice (all values 0, every field editable). */
export interface PriceResult { found: boolean; minHr: number; minKm: number; basicRate: number; extraHrRate: number; extraKmRate: number }

/** A saved booking person / guest offered as a suggestion. */
export interface PersonSuggestion { id: number; name: string; phone: string; email: string }

export interface PhoneCheck { exists: boolean; matches: { id: number; name: string }[] }

export interface CreatedBookings {
  bookings: { id: number; bookingNo: string; startDate: string; endDate: string }[];
  price: PriceResult;
}

export const bookingKeys = {
  all: ["admin", "bookings"] as const,
  options: ["admin", "bookings", "form-options"] as const,
  rates: (divisionId: string, date: string) => ["admin", "bookings", "rate-options", divisionId, date] as const,
};

export const useBookingFormOptions = () =>
  useQuery({ queryKey: bookingKeys.options, queryFn: () => apiRequest<BookingFormOptions>("/bookings/form-options"), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** The cities / vehicle types / duty types for a division on a start date (only asked once both are chosen). */
export const useRateOptions = (divisionId: string, date: string) =>
  useQuery({
    queryKey: bookingKeys.rates(divisionId, date),
    queryFn: () => apiRequest<RateOptions>(`/bookings/rate-options?divisionId=${divisionId}&date=${date}`),
    enabled: Boolean(divisionId && date), staleTime: 60_000, refetchOnWindowFocus: false,
  });

const qs = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();

export const fetchPrice = (p: { divisionId: string; date: string; cityId: string; vehicleTypeId: string; dutyTypeId: string }) =>
  apiRequest<PriceResult>(`/bookings/price?${qs(p)}`);

export const fetchPeople = (divisionId: string, q: string) => apiRequest<{ rows: PersonSuggestion[] }>(`/bookings/people?${qs({ divisionId, q })}`).then((r) => r.rows);
export const fetchGuests = (divisionId: string, q: string) => apiRequest<{ rows: PersonSuggestion[] }>(`/bookings/guests?${qs({ divisionId, q })}`).then((r) => r.rows);
/** Previous reporting / drop addresses of saved guests (guests typed as new entries have none). */
export const useGuestAddresses = (divisionId: string, guestIds: number[]) => {
  const ids = [...guestIds].sort((a, b) => a - b).join(",");
  return useQuery({
    queryKey: ["admin", "bookings", "guest-addresses", divisionId, ids],
    queryFn: () => apiRequest<{ reporting: string[]; drop: string[] }>(`/bookings/guest-addresses?${qs({ divisionId, guestIds: ids })}`),
    enabled: Boolean(divisionId && ids), staleTime: 30_000, refetchOnWindowFocus: false,
  });
};
export const checkPhone = (kind: "person" | "guest", divisionId: string, phone: string, exceptId: number) =>
  apiRequest<PhoneCheck>(`/bookings/phone-check?${qs({ kind, divisionId, phone, exceptId })}`);

/** An earlier booking with the same customer, division, guest, dates and city. */
export interface DuplicateBooking { id: number; bookingNo: string; startDate: string; endDate: string; guestName: string; guestPhone: string }

/** Asks the server whether the booking about to be saved looks like one that already exists. */
export function useCheckDuplicate() {
  const csrf = useCsrfToken();
  return async (body: unknown) =>
    (await apiRequest<{ duplicates: DuplicateBooking[] }>("/bookings/duplicate-check", { method: "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } })).duplicates;
}

export function useCreateBooking() {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: unknown) => apiRequest<CreatedBookings>("/bookings", { method: "POST", body: JSON.stringify(body), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: bookingKeys.all }),
  });
}

/** Uploads ONE file (the backend takes one file per request) to a booking, and to the other bookings of the same save (`also`) without sending it again. */
export function useUploadBookingDocument() {
  const csrf = useCsrfToken();
  return async (bookingId: number, file: File, also: number[] = []) => {
    const form = new FormData();
    if (also.length) form.append("alsoBookingIds", also.join(","));
    form.append("document", file); // the text field goes first so the server has it when it reads the file
    return apiRequest<{ id: number }>(`/bookings/${bookingId}/documents`, { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
  };
}
