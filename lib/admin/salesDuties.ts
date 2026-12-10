"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { UpcomingOptions } from "./upcomingBookings";

export const salesDutyKeys = { all: ["admin", "sales-duties"] as const };

/** The filter data of the screen (the booking list's, with this screen's own date frame). */
export const useSalesDutyOptions = () =>
  useQuery({ queryKey: [...salesDutyKeys.all, "options"] as const, queryFn: () => apiRequest<UpcomingOptions>("/sales-duties/options"), staleTime: 60_000, refetchOnWindowFocus: false });

/** The duty slip was marked received by mistake: the booking goes back to Dispatched. */
export function useCancelReceived() {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number }>(`/sales-duties/${v.id}/cancel-received`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: salesDutyKeys.all }); void qc.invalidateQueries({ queryKey: ["admin", "upcoming-bookings"] }); },
  });
}

// ---- Close sales duty ---------------------------------------------------------------------------------------------------------------------
type Opt = { id: number; label: string };
export interface CloseForm {
  booking: {
    id: number; bookingNo: string; customer: string; division: string; startDate: string; endDate: string; reportingTimeId: number; dropTimeId: number;
    reportingAddress: string; dropAddress: string; vehicleTypeId: number; dutyTypeId: number; vehicleType: string; dutyType: string; vehicleNo: string; guests: string[]; purchaseValue: number;
    detail: {
      city: string; bookedBy: string; guestList: { name: string; mobile: string }[]; startTime: string; endTime: string;
      rates: { minHr: number; minKm: number; basicRate: number; extraKmRate: number; extraHrRate: number; nextMoveKm: number; nextMoveHr: number; nextMove: string };
      allowances: { overTimePerHour: number; outstation: number; overnight: number; sunday: number; earlyStart: number; earlyStartTime: string; night: number; nightTime: string; extraDuty: number; driverDaily: number };
    };
  };
  options: { reportingTimes: Opt[]; dropTimes: Opt[]; vehicleTypes: Opt[]; dutyTypes: (Opt & { categoryId: number })[]; billingItems: Opt[] };
  limits: { maxKm: number; maxAmount: number; maxItems: number; maxLength: { releasingPlace: number; remarks: number }; maxFileBytes: number };
}
/** The bill of a closed duty (utils/dutyCalc.js on the server). */
export interface Calc {
  usageDay: number; basicRate: number; basic: number;
  extraKm: number; extraKmRate: number; extraKmAmount: number;
  extraHr: { hr: number; min: number }; extraHrRate: number; extraHrAmount: number;
  outstationDays: number; outstationRate: number; outstationAmount: number;
  overnightDays: number; overnightRate: number; overnightAmount: number;
  sundays: number; sundayRate: number; sundayAmount: number;
  earlyCount: number; earlyRate: number; earlyAmount: number;
  nightCount: number; nightRate: number; nightAmount: number;
  driverDailyDays: number; driverDailyRate: number; driverDailyAmount: number;
  parking: number; toll: number; others: number;
  carAmount: number; extrasAmount: number; total: number; purchaseValue: number; profit: number;
}
export interface PriceResult { usageDay: number; usageHours: number; usageKm: number; billingPattern: number; calc: Calc }

export const useCloseForm = (id: number | null) =>
  useQuery({ queryKey: [...salesDutyKeys.all, "close", id] as const, queryFn: () => apiRequest<CloseForm>(`/sales-duties/${id}/close`), enabled: id !== null, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** The typed values as the request fields (strings: the same names for the price check and the save). */
export interface CloseFields {
  startDate: string; endDate: string; startTimeId: string; endTimeId: string; garageOutKm: string; garageInKm: string; parkingAmount: string; tollAmount: string;
  vehicleTypeId: string; dutyTypeId: string; lastDayWave: string; releasingPlace: string; remarks: string; items: { billingItemId: number; amount: string }[];
}
const fieldsBody = (f: CloseFields) => ({ ...f, items: JSON.stringify(f.items) });

export function useClosePrice() {
  const csrf = useCsrfToken();
  return useMutation({ mutationFn: async (v: { id: number; fields: CloseFields }) => apiRequest<PriceResult>(`/sales-duties/${v.id}/close/price`, { method: "POST", body: JSON.stringify(fieldsBody(v.fields)), headers: { "X-CSRF-Token": await csrf() } }) });
}

export interface CloseFiles { parking: File | null; toll: File | null; slip: File | null; items: (File | null)[] }
export function useCloseDuty() {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: { id: number; fields: CloseFields; files: CloseFiles }) => {
      const form = new FormData();
      for (const [k, val] of Object.entries(fieldsBody(v.fields))) form.append(k, val as string);
      if (v.files.parking) form.append("parking", v.files.parking);
      if (v.files.toll) form.append("toll", v.files.toll);
      if (v.files.slip) form.append("slip", v.files.slip);
      v.files.items.forEach((f, n) => { if (f) form.append(`item${n}`, f); });
      return apiRequest<{ id: number; total: number }>(`/sales-duties/${v.id}/close`, { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: salesDutyKeys.all }); void qc.invalidateQueries({ queryKey: ["admin", "upcoming-bookings"] }); },
  });
}
