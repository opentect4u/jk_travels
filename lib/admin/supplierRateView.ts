"use client";

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import type { Period } from "./supplierRates";

export interface RateLookup {
  suppliers: { id: number; name: string; owner: string; branchName: string | null }[];
  agreements: { id: number; fromDate: string; toDate: string; period: Period }[];
  cities: { id: number; name: string; state: string | null }[];
  vehicleTypes: { id: number; name: string }[];
}

export interface RateCardData {
  agreement: { id: number; supplierName: string; owner: string; fromDate: string; toDate: string; period: Period; hasCopy: boolean; branchName: string | null };
  supplier: { name: string; owner: string; mobile: string; mobile2: string; email: string } | null;
  set: {
    id: number; city: string; state: string | null; vehicleType: string; billingPattern: string | null;
    overTime: number; outstation: number; outstationOvernight: number; sunday: number; earlyStart: number; earlyStartTime: string; night: number; nightTime: string; extraDuty: number; driverDaily: number;
    duties: { dutyType: string; minHr: number; minKm: number; basicRate: number; extraKmRate: string; extraHrRate: number; nextMoveKm: number; nextMoveHr: number; nextMove: string }[];
    fuel: { fuelType: string; fuelRate: string; average: string }[];
  };
}

/** The dropdown lists for the chosen supplier / agreement / city (each list only fills once its parent is chosen). */
export const useRateLookup = (supplierId: string, agreementId: string, cityId: string) =>
  useQuery({
    queryKey: ["admin", "supplier-rate-view", "lookup", supplierId, agreementId, cityId],
    queryFn: () => apiRequest<RateLookup>(`/supplier-rate-view/lookup?supplierId=${supplierId}&agreementId=${agreementId}&cityId=${cityId}`),
    staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, placeholderData: (prev) => prev,
  });

/** The rate card once supplier, agreement, city and vehicle type are all chosen. */
export const useRateCard = (agreementId: string, cityId: string, vehicleTypeId: string) =>
  useQuery({
    queryKey: ["admin", "supplier-rate-view", "card", agreementId, cityId, vehicleTypeId],
    queryFn: () => apiRequest<RateCardData>(`/supplier-rate-view/card?agreementId=${agreementId}&cityId=${cityId}&vehicleTypeId=${vehicleTypeId}`),
    enabled: Boolean(agreementId && cityId && vehicleTypeId), retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
  });

/** One row of the "all rate sets" table (GET /supplier-rate-view/sets). */
export interface RateSetListRow {
  id: number;
  agreementId: number;
  supplierId: number;
  supplierName: string;
  owner: string;
  mobile: string;
  mobile2: string;
  cityId: number;
  city: string;
  state: string | null;
  vehicleTypeId: number;
  vehicleType: string;
  fromDate: string;
  toDate: string;
  period: Period;
  billingPattern: string | null;
  duties: number;
  minRate: number | null;
  overTime: number;
  night: number;
  outstationOvernight: number;
  driverDaily: number;
  branchName: string | null;
  /** Encrypted ids for the Edit link (added in the browser). */
  ref: string;
  agreementRef: string;
}

/** The choices of the table's filters. */
export const useRateSetFilters = () =>
  useQuery({ queryKey: ["admin", "supplier-rate-view", "set-filters"], queryFn: () => apiRequest<{ vehicleTypes: { id: number; name: string }[] }>("/supplier-rate-view/sets/filters"), staleTime: 60_000, refetchOnWindowFocus: false });
