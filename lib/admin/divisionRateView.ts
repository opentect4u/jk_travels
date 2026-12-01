"use client";

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import type { DivisionSummary } from "./divisionAddresses";

export type AgreementPeriod = "current" | "upcoming" | "expired";

export interface ViewAgreement { id: number; fromDate: string; toDate: string; period: AgreementPeriod; hasCopy: boolean; rateSets: number }

export interface ViewDuty {
  dutyType: string; minHr: number; minKm: number; basicRate: number; extraKmRate: string; extraHrRate: number; nextMoveKm: number; nextMoveHr: number; nextMove: string;
}
/** One rate set = one city + vehicle type of an agreement, with its allowances and duty chart. */
export interface ViewSet {
  id: number; cityId: number; city: string; state: string | null; vehicleTypeId: number; vehicleType: string; billingPattern: string | null;
  overTime: number; outstation: number; outstationOvernight: number; sunday: number; earlyStart: number; earlyStartTime: string | null; night: number; nightTime: string | null; extraDuty: number; driverDaily: number;
  duties: ViewDuty[];
}

const keys = {
  list: (did: number) => ["admin", "divisions", "rate-view", did] as const,
  one: (did: number, aid: number) => ["admin", "divisions", "rate-view", did, aid] as const,
};

/** The division and its agreements, newest first (GET /divisions/:id/rate-view). */
export const useRateViewAgreements = (did: number | null) =>
  useQuery({ queryKey: keys.list(did ?? 0), queryFn: () => apiRequest<{ division: DivisionSummary; agreements: ViewAgreement[] }>(`/divisions/${did}/rate-view`), enabled: did !== null, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** The rate sets (with duty charts) of one agreement. */
export const useRateViewAgreement = (did: number | null, aid: number | null) =>
  useQuery({ queryKey: keys.one(did ?? 0, aid ?? 0), queryFn: () => apiRequest<{ agreement: ViewAgreement; sets: ViewSet[] }>(`/divisions/${did}/rate-view/${aid}`), enabled: did !== null && aid !== null, retry: false, gcTime: 30_000, staleTime: 0, refetchOnWindowFocus: false });
