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
  /** Dispatching is allowed from this long before the garage-out time; `dispatchOpen` = that moment has come, `dispatchOpensAt` = "DD-MM-YYYY HH:MM". */
  dispatchOpen: boolean;
  dispatchOpensAt: string | null;
  customer: string;
  division: string;
  branch: string | null;
  personName: string;
  personPhone: string;
  personEmail: string | null;
  supplierOwner: string | null;
  supplierPhone: string | null;
  /** The vehicle type of the car that was allotted (it can differ from the booked type). */
  allotVehicleType: string | null;
  city: string | null;
  vehicleType: string | null;
  duty: string | null;
  supplier: string | null;
  groupName: string | null;
  /** The booking group's event and booking person (bookings made by Group Booking). */
  eventName: string | null; eventFrom: string | null; eventTo: string | null; groupPerson: string | null; groupPersonPhone: string | null;
  guestName: string | null;
  guestCount: number;
  carNo: string | null;
  /** An Allotted booking can lack its vehicle and / or driver (a supplier allotted before either was known). */
  /** False while the booking's basic rate is zero (no agreement rate was found): add it on Edit Booking before allotting. */
  hasRate: boolean;
  /** Notifications already sent: the booking confirmation, the vehicle and driver details (+ `...Updated` = sent again after a change), the guest details to the supplier / the driver. */
  sentConfirmBookedBy: boolean; sentConfirmGuest: boolean;
  sentDetailsBookedBy: boolean; detailsUpdatedBookedBy: boolean; sentDetailsGuest: boolean; detailsUpdatedGuest: boolean;
  sentSupplier: boolean; sentDriver: boolean;
  hasVehicle: boolean;
  hasDriver: boolean;
  driverName: string | null;
  driverPhone: string | null;
  labels: BookingLabel[];
  alert: DispatchAlert;
  /** "1" Company / Customer, "2" Personal */
  billTo: string;
  reportingAddress: string;
  dropAddress: string;
  flightTrainNumber: string;
  /** Customer remarks / JK Travels remarks. */
  remarks: string;
  operatorNotes: string;
  personExternalId: string | null;
  garageBefore: string | null;
  guests: BookingGuest[];
}

export interface BookingGuest { id: number; masterId: number; name: string; phone: string | null; email: string | null; externalId: string | null }

/** The whole booking (GET /booking-list/:id). */
export interface BookingDetail extends UpcomingRow {
  branchId: number; customerId: number; divisionId: number; personId: number;
  cityId: number; vehicleTypeId: number; dutyTypeId: number;
  dispatchCity: string | null;
  shortReportingAddress: string;
  minHr: string; minKm: string; basicRate: string; extraHrRate: string; extraKmRate: string;
  cancellationReason: string; createdAt: string; createdBy: string | null;
  activity: { text: string; by: string | null; at: string }[];
  documentCount: number;
}

/** An own driver: `vehicles` = cars he is the regular driver of, `busyWith` = another booking that holds him on overlapping dates. */
export interface AllotDriver { id: number; name: string; phone: string; vehicles: string | null; busyWith: string | null; busyStatus: "3" | "4" | null; onThis: boolean }
export interface AllotVehicle { id: number; carNo: string; typeId: number; type: string | null; driverId: number | null; driverName: string | null; driverPhone: string | null; busyWith: string | null; busyStatus: "3" | "4" | null; onThis: boolean }
export interface AllotSupplier { id: number; name: string; owner: string; phone: string; inCity: boolean; cities: string | null; cityIds: number[] }
/** What the Allot dialog lists (GET /booking-list/:id/allot-options). */
export interface AllotOptions {
  vehicleTypeId: number; cityId: number;
  vehicles: AllotVehicle[]; drivers: AllotDriver[]; suppliers: AllotSupplier[];
}
export interface SupplierDetails {
  vehicles: { id: number; typeId: number; type: string | null; vehicleNo: string }[];
  drivers: { id: number; name: string; phone: string; phone2: string }[];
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
  tabs: { value: string; label: string }[];
  from: string;
  to: string;
  /** The dates each tab opens with (by tab value). */
  frames: Record<string, { from: string; to: string }>;
  maxRangeDays: number;
  soonMinutes: number;
  refreshSeconds: number;
  maxGuests: number;
  phoneDigits: { min: number; max: number };
  maxLength: { guestName: number; email: number; externalId: number; remarks: number; cancelReason: number; placard: number };
  showBranch: boolean;
  startDate: { today: string };
}

export const upcomingKeys = {
  all: ["admin", "upcoming-bookings"] as const,
  options: ["admin", "upcoming-bookings", "options"] as const,
  detail: (id: number) => ["admin", "upcoming-bookings", "detail", id] as const,
};

export const useUpcomingOptions = () =>
  useQuery({ queryKey: upcomingKeys.options, queryFn: () => apiRequest<UpcomingOptions>("/booking-list/form-options"), staleTime: 60_000, refetchOnWindowFocus: false });

/** The guest names saved for one customer (the Guest filter's list); nothing is asked until a customer is chosen. */
export const useGuestNames = (customerId: string, base = "/booking-list") =>
  useQuery({ queryKey: [...upcomingKeys.all, "guest-names", base, customerId] as const, queryFn: () => apiRequest<string[]>(`${base}/guest-names?customerId=${customerId}`), enabled: Boolean(customerId), staleTime: 60_000, refetchOnWindowFocus: false });

/** The full booking for the View / Print dialogs; always fresh when the dialog opens. */
/** `base` = the endpoint that serves the booking (the booking list, or another screen that shows bookings read only). */
export const useBookingDetail = (id: number | null, base = "/booking-list") =>
  useQuery({ queryKey: [...upcomingKeys.detail(id ?? 0), base] as const, queryFn: () => apiRequest<BookingDetail>(`${base}/${id}`), enabled: id !== null, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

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
    // not returned: the dialog's own onSuccess (which closes it) must run at once, not after the list has been fetched again
    onSuccess: () => { void qc.invalidateQueries({ queryKey: upcomingKeys.all }); void qc.invalidateQueries({ queryKey: ["admin", "sales-duties"] }); void qc.invalidateQueries({ queryKey: ["admin", "purchase-duties"] }); }, // the duties screens reuse these actions
  });
}

export const useSetLabels = () => useAction((v: { id: number; labelIds: number[] }) => ({ path: `/${v.id}/labels`, method: "PUT", body: { labelIds: v.labelIds } }));
export const useSetRemarks = () => useAction((v: { id: number; remarks: string; operatorNotes: string }) => ({ path: `/${v.id}/remarks`, method: "PUT", body: { remarks: v.remarks, operatorNotes: v.operatorNotes } }));
export const useCancelBooking = () => useAction((v: { id: number; reason: string }) => ({ path: `/${v.id}/cancel`, method: "POST", body: { reason: v.reason } }));
export interface Channels { email: boolean; sms: boolean; whatsapp: boolean }
export interface ConfirmationOptions {
  bookingNo: string; bookingType: string; message: string;
  channels: { bookedBy: Channels; guest: Channels; other: Channels };
  bookedBy: { name: string; phone: string; email: string };
  guests: { id: number; name: string; phone: string; email: string }[];
  maxLength: { guestName: number; email: number };
}
export interface ConfirmationResult { id: number; simulated: boolean; results: { kind: "bookedBy" | "guest" | "other"; name: string; sent: string[]; skipped: boolean }[] }
/** A person typed into the "Custom" row of the send dialogs: each channel goes to exactly what is typed for it. */
export interface CustomPerson { name: string; sms: string; whatsapp: string; email: string }
export type ConfirmationBody = { bookedBy: boolean; guestIds: number[]; via: Record<string, Channels>; others: CustomPerson[] };
/** "confirmation" = the booking confirmation; "vehicle" = the vehicle and driver details (same people, other text). */
export type MessageKind = "confirmation" | "vehicle";
const KIND_PATH: Record<MessageKind, string> = { confirmation: "confirmation", vehicle: "vehicle-details" };
export const useConfirmationOptions = (id: number, kind: MessageKind = "confirmation") =>
  useQuery({ queryKey: [...upcomingKeys.all, KIND_PATH[kind], id] as const, queryFn: () => apiRequest<ConfirmationOptions>(`/booking-list/${id}/${KIND_PATH[kind]}`), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });
export const useSendConfirmation = (kind: MessageKind = "confirmation") => useAction<{ id: number } & ConfirmationBody, ConfirmationResult>((v) => ({ path: `/${v.id}/${KIND_PATH[kind]}`, method: "POST", body: { bookedBy: v.bookedBy, guestIds: v.guestIds, via: v.via, others: v.others } }));
export interface DetailsOptions {
  bookingNo: string; message: string; ownCar: boolean; channels: { other: Channels };
  supplier: { name: string; phone: string; email: string } | null; driver: { name: string; phone: string; email: string } | null;
  maxLength: { guestName: number; email: number };
}
export interface DetailsResult { id: number; simulated: boolean; results: { kind: "supplier" | "driver" | "other"; name: string; sent: string[]; skipped: boolean }[] }
export type DetailsBody = { supplier: boolean; driver: boolean; via: Record<string, Channels>; others: CustomPerson[] };
export const useDetailsOptions = (id: number) =>
  useQuery({ queryKey: [...upcomingKeys.all, "guest-details", id] as const, queryFn: () => apiRequest<DetailsOptions>(`/booking-list/${id}/guest-details`), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });
export const useSendDetails = () => useAction<{ id: number } & DetailsBody, DetailsResult>((v) => ({ path: `/${v.id}/guest-details`, method: "POST", body: { supplier: v.supplier, driver: v.driver, via: v.via, others: v.others } }));
export const useUndispatchBooking = () => useAction((v: { id: number }) => ({ path: `/${v.id}/undispatch`, method: "POST", body: {} }));
export const useSlipReceived = () => useAction((v: { id: number }) => ({ path: `/${v.id}/slip-received`, method: "POST", body: {} }));
export const useDispatchBooking = () => useAction((v: { id: number }) => ({ path: `/${v.id}/dispatch`, method: "POST", body: {} }));
export const useSetConfirmed = () => useAction((v: { id: number; confirmed: boolean }) => ({ path: `/${v.id}/${v.confirmed ? "confirm" : "unconfirm"}`, method: "POST", body: {} }));
/** `re` = re-allotting an Allotted booking (the server wants the flag, so a stale screen cannot overwrite an allotment). */
export const useAllotOptions = (id: number, re = false) =>
  useQuery({ queryKey: [...upcomingKeys.all, "allot", id, re] as const, queryFn: () => apiRequest<AllotOptions>(`/booking-list/${id}/allot-options${re ? "?reallot=1" : ""}`), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });
export const useSupplierDetails = (id: number, supplierId: number | null, re = false) =>
  useQuery({ queryKey: [...upcomingKeys.all, "allot", id, "supplier", supplierId, re] as const, queryFn: () => apiRequest<SupplierDetails>(`/booking-list/${id}/allot-suppliers/${supplierId}${re ? "?reallot=1" : ""}`), enabled: supplierId !== null, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });
export const useAllotOwn = () => useAction((v: { id: number; vehicleId: number; driverId: number; reallot?: boolean; driverOnly?: boolean }) => ({ path: `/${v.id}/allot/own`, method: "POST", body: { vehicleId: v.vehicleId, driverId: v.driverId, reallot: v.reallot, driverOnly: v.driverOnly } }));
export interface SupplierParts extends SupplierDetails { supplier: { id: number; name: string }; vehicleTypeId: number; currentVehicleId: number; currentDriverId: number }
/** The supplier of an Allotted booking with its vehicles and drivers, and what is on the booking now. */
export const useSupplierParts = (id: number) =>
  useQuery({ queryKey: [...upcomingKeys.all, "allot-parts", id] as const, queryFn: () => apiRequest<SupplierParts>(`/booking-list/${id}/allot-parts`), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });
export const useSetSupplierParts = () => useAction((v: { id: number } & Pick<SupplierAllotBody, "vehicle" | "driver">) => ({ path: `/${v.id}/allot/parts`, method: "POST", body: { vehicle: v.vehicle, driver: v.driver } }));
export const useClearAllotment = () => useAction((v: { id: number }) => ({ path: `/${v.id}/allot/clear`, method: "POST", body: {} }));
export type SupplierAllotBody = { supplierId: number; vehicle?: { id: number } | { typeId: number; vehicleNo: string }; driver?: { id: number } | { name: string; mobile: string } };
export const useAllotSupplier = () => useAction((v: { id: number; reallot?: boolean } & SupplierAllotBody) => ({ path: `/${v.id}/allot/supplier`, method: "POST", body: { supplierId: v.supplierId, vehicle: v.vehicle, driver: v.driver, reallot: v.reallot } }));
/** `masterId` = the saved guest picked from the suggestions (its phone / email are updated when changed); without it the guest is saved as a new entry. */
export const useAddGuest = () => useAction((v: { id: number; masterId?: number | null; name: string; phone: string; email: string; externalId: string }) => ({ path: `/${v.id}/guests`, method: "POST", body: { id: v.masterId ?? undefined, name: v.name, phone: v.phone, email: v.email, externalId: v.externalId } }));
/** Saved guests of the booking's customer + division that match what is typed. */
export const fetchGuestSuggestions = (id: number, q: string) => apiRequest<{ rows: { id: number; name: string; phone: string; email: string }[] }>(`/booking-list/${id}/guest-suggestions?q=${encodeURIComponent(q)}`).then((r) => r.rows);
export const useRemoveGuest = () => useAction((v: { id: number; guestId: number }) => ({ path: `/${v.id}/guests/${v.guestId}`, method: "DELETE" }));
export const useCloneBooking = () => useAction<{ id: number; startDate: string; endDate: string }, { bookings: Made[] }>((v) => ({ path: `/${v.id}/clone`, method: "POST", body: { startDate: v.startDate, endDate: v.endDate } }));
export const useRecordPrint = () => useAction((v: { id: number; kind: "duty-slip" | "placard" }) => ({ path: `/${v.id}/${v.kind}`, method: "POST", body: {} }));
