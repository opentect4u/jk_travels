"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";
import type { UpcomingOptions } from "./upcomingBookings";

/** The two sides of Operations > Duties share every screen: sales (what the customer pays) and purchase (what the supplier is paid). */
export type DutySide = "sales" | "purchase";
const BASE: Record<DutySide, string> = { sales: "/sales-duties", purchase: "/purchase-duties" };
export const dutyBase = (side: DutySide) => BASE[side];
export const dutyKeys = (side: DutySide) => ({ all: ["admin", side === "sales" ? "sales-duties" : "purchase-duties"] as const });
export const salesDutyKeys = dutyKeys("sales");

/** The filter data of the screen (the booking list's, with this screen's own date frame). */
export const useSalesDutyOptions = (side: DutySide = "sales") =>
  useQuery({ queryKey: [...dutyKeys(side).all, "options"] as const, queryFn: () => apiRequest<UpcomingOptions>(`${BASE[side]}/options`), staleTime: 60_000, refetchOnWindowFocus: false });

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
/** The rates a duty is priced with. The first two (minimum hours / km) are fixed; the rest, the basic rate included, the user may change before the bill is worked out. Times are "HH:MM". */
export interface RateSet {
  minHr: number; minKm: number; basicRate: number;
  extraHrRate: number; extraKmRate: number; outstationAllowance: number; outstationOvernightAllowance: number; sundayAllowance: number;
  earlyStartAllowance: number; earlyStartTime: string; nightAllowance: number; nightAllowanceTime: string; driverDailyAllowance: number;
}
export type RateSource = "booking" | "master" | "saved";
type Opt = { id: number; label: string };
export interface CloseForm {
  booking: {
    id: number; bookingNo: string; customer: string; division: string; startDate: string; endDate: string; reportingTimeId: number; dropTimeId: number; /** the reporting-time entry of the garage-out time: the start time the form begins with */ garageStartTimeId: number | null;
    reportingAddress: string; dropAddress: string; vehicleTypeId: number; dutyTypeId: number; vehicleType: string; dutyType: string; vehicleNo: string; driverName: string; guests: string[]; /** the sales value (purchase screen only: sales data may flow into purchase, never the reverse) */ otherValue?: number; supplier?: string;
    detail: {
      city: string; bookedBy: string; guestList: { name: string; mobile: string }[]; startTime: string; endTime: string;
      rates: { minHr: number; minKm: number; basicRate: number; extraKmRate: number; extraHrRate: number; nextMoveKm: number; nextMoveHr: number; nextMove: string };
      allowances: { overTimePerHour: number; outstation: number; overnight: number; sunday: number; earlyStart: number; earlyStartTime: string; night: number; nightTime: string; extraDuty: number; driverDaily: number };
    };
  };
  /** the rates the pricing section starts with, and where they come from: "booking" | "master" | "saved" */
  rates: RateSet; rateSource: RateSource;
  /** set when no agreement rate was found (the minimum hours / km then come from the duty type master) */ rateNote?: string | null;
  /** vehicle type + duty type pairs that have an applicable rate in the agreement; empty = no agreement, nothing is filtered */ applicable?: { vehicleTypeId: number; dutyTypeId: number }[];
  options: { reportingTimes: Opt[]; dropTimes: Opt[]; vehicleTypes: Opt[]; dutyTypes: (Opt & { categoryId: number })[]; billingItems: Opt[] };
  /** purchase close only: closed = the sales duty is closed (null when editing), fetched = the trip fields below were filled from it */
  sales?: { closed: boolean | null; fetched: boolean };
  /** when editing: the saved duty slip; on a first purchase close: the trip as the sales close saved it (no files) */
  saved: null | {
    startDate: string; endDate: string; startTimeId: number; endTimeId: number; garageOutKm: number; garageInKm: number; parking: number; parkingFile: string; toll: number; tollFile: string;
    releasingPlace: string; remarks: string; slipFile: string; vehicleTypeId: number; dutyTypeId: number; lastDayWave: string; addValue?: number; discount?: number; items: { id: number; billingItemId: number; amount: number; file: string; label: string }[];
  };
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
  carAmount: number; extrasAmount: number; total: number; purchaseValue: number; salesValue?: number; profit: number;
}
/** One editable line of the bill ("Get Price Edit"): count x rate (the extra hour line has hr + min instead of a count). */
export interface BillLine { key: string; label: string; unit: string; n?: number; hr?: number; min?: number; rate: number }
export interface PriceResult { rates: RateSet; usageDay: number; usageHours: number; usageKm: number; billingPattern: number; calc: Calc; lines: BillLine[]; fixed: { parking: number; toll: number; others: number } }

/** `mode`: "close" = the first entry of the duty slip, "edit" = correcting a saved one (an unbilled duty). */
export type CloseMode = "close" | "edit";
export const useCloseForm = (id: number | null, mode: CloseMode = "close", side: DutySide = "sales") =>
  useQuery({ queryKey: [...dutyKeys(side).all, mode, id] as const, queryFn: () => apiRequest<CloseForm>(`${BASE[side]}/${id}/${mode}`), enabled: id !== null, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** The typed values as the request fields (strings: the same names for the price check and the save). */
export interface CloseFields {
  startDate: string; endDate: string; startTimeId: string; endTimeId: string; garageOutKm: string; garageInKm: string; parkingAmount: string; tollAmount: string;
  vehicleTypeId: string; dutyTypeId: string; lastDayWave: string; releasingPlace: string; remarks: string; items: { billingItemId: number; amount: string; keepId?: number }[];
  /** Edit only: the corrected lines of the bill, as JSON text ({ lines, addValue, discount }). */
  override?: string;
  /** The editable rates as typed (JSON text of the RateSet) and where the fixed ones come from. */
  rates?: string; rateSource?: string;
}
const fieldsBody = (f: CloseFields) => { const { override, ...rest } = f; return { ...rest, items: JSON.stringify(f.items), ...(override ? { override } : {}) }; };

export function useClosePrice(mode: CloseMode = "close", side: DutySide = "sales") {
  const csrf = useCsrfToken();
  return useMutation({ mutationFn: async (v: { id: number; fields: CloseFields }) => apiRequest<PriceResult>(`${BASE[side]}/${v.id}/${mode}/price`, { method: "POST", body: JSON.stringify(fieldsBody(v.fields)), headers: { "X-CSRF-Token": await csrf() } }) });
}

export interface CloseFiles { parking: File | null; toll: File | null; slip: File | null; items: (File | null)[] }
export function useCloseDuty(mode: CloseMode = "close", side: DutySide = "sales") {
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
      return apiRequest<{ id: number; total: number }>(`${BASE[side]}/${v.id}/${mode}`, { method: "POST", body: form, headers: { "X-CSRF-Token": await csrf() } });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: dutyKeys(side).all }); void qc.invalidateQueries({ queryKey: ["admin", "upcoming-bookings"] }); },
  });
}

/** An attachment of a saved duty slip (kind = parking | toll | slip | item-<id>) as a Blob (fetched with the session cookie). */
export async function fetchDutyFile(id: number, kind: string, side: DutySide = "sales"): Promise<Blob> {
  const res = await fetch(`/api${BASE[side]}/${id}/file/${kind}`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}

/** Open it in a new tab without putting ids in a visible address. */
export async function openDutyFile(id: number, kind: string, side: DutySide = "sales") {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const url = URL.createObjectURL(await fetchDutyFile(id, kind, side));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

export interface DutyFile { kind: string; label: string; amount?: number }
/** Every attachment of a saved duty slip (parking, toll, scanned slip, extra billing items). */
export const useDutyFiles = (id: number | null, side: DutySide = "sales") =>
  useQuery({ queryKey: [...dutyKeys(side).all, "files", id] as const, queryFn: () => apiRequest<DutyFile[]>(`${BASE[side]}/${id}/files`), enabled: id !== null, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** The saved duty slip as the printed form shows it (the "View duty slip" screen). */
export interface DutySlipData {
  startDate: string; endDate: string; startTime: string; endTime: string; garageOutKm: number; garageInKm: number; usageKm: number; usageDay: number; usageHr: number; usageMin: number;
  releasingPlace: string; remarks: string; parking: number; toll: number; others: number;
}
export const useDutySlip = (id: number | null, side: DutySide) =>
  useQuery({ queryKey: [...dutyKeys(side).all, "slip", id] as const, queryFn: () => apiRequest<DutySlipData>(`${BASE[side]}/${id}/slip`), enabled: id !== null, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** Take a closed (unbilled) duty back to "duty slip received". */
export function useRemoveUnbilled(side: DutySide) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: { id: number }) => apiRequest<{ id: number }>(`${BASE[side]}/${v.id}/remove-unbilled`, { method: "POST", body: "{}", headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: dutyKeys(side).all }); void qc.invalidateQueries({ queryKey: ["admin", "upcoming-bookings"] }); },
  });
}

/** The rates of the master (customer > division > rate details; the supplier's agreement on the purchase side) for a vehicle and duty type. */
export function useCloseRates(mode: CloseMode = "close", side: DutySide = "sales") {
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (v: { id: number; vehicleTypeId: string; dutyTypeId: string; rateSource: RateSource }) =>
      apiRequest<{ rates: RateSet; source: RateSource; note?: string | null }>(`${BASE[side]}/${v.id}/${mode}/price`, { method: "POST", body: JSON.stringify({ ratesOnly: "1", vehicleTypeId: v.vehicleTypeId, dutyTypeId: v.dutyTypeId, rateSource: v.rateSource }), headers: { "X-CSRF-Token": await csrf() } }),
  });
}
