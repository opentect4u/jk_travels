"use client";

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";

/** Dashboard (backend: services/dashboard.service.js). A section is null when the user's role does not cover the screen behind it; a figure is missing for the same reason. */
export interface Pipeline {
  booked?: number; bookedSoon?: number; bookedPast?: number; allotted?: number; allottedDue?: number; dispatched?: number; slipLate?: number;
  startToday?: number; startTomorrow?: number; onRoad?: number; cancelledToday?: number;
  salesToClose?: number; salesToBill?: number; salesToBillValue?: number; purchaseToClose?: number; purchaseToBill?: number; purchaseToBillValue?: number;
}
export interface Receivables { monthInvoiced?: number; monthInvoices?: number; unpaid?: number; balance?: number; overdue?: number; overdueBalance?: number; monthReceived?: number; receiptsToSettle?: number }
export interface Payables { monthInvoiced?: number; monthInvoices?: number; unpaid?: number; balance?: number; monthPaid?: number; paymentsToSettle?: number }
export interface TodayTrip {
  id: number; bookingNo: string; status: string; alert: "late" | "soon" | "none"; reportingTime: string | null; dispatchAt: string | null; customer: string; guestName: string | null; guestCount: number;
  city: string | null; vehicleType: string | null; duty: string | null; carNo: string | null; driverName: string | null; supplier: string | null; branch: string | null;
}
export interface BranchRow { id: number; branch: string; startToday: number; onRoad: number; toAllot: number; toClose: number; toBill: number; monthInvoiced: number; balance: number; overdueBalance: number }
export interface ActivityRow { id: number; at: string; type: string; level: string; userName: string | null; narration: string }
export interface DashboardData {
  today: string;
  scope: { mode: "GLOBAL" | "BRANCH"; branchName: string | null };
  refreshSeconds: number;
  settings: { overdueInvoiceDays: number; slipOverdueDays: number; expiryWarnDays: number };
  pipeline: Pipeline | null; receivables: Receivables | null; payables: Payables | null;
  documents: { expired: number; expiring: number } | null;
  fleet: { vehicles: number; drivers: number; vehiclesBusy: number; driversBusy: number } | null;
  bookingTrend: { day: string; live: number; cancelled: number }[] | null;
  moneyTrend: { sales: boolean; purchase: boolean; months: { month: string; sales: number; purchase: number }[] } | null;
  topCustomers: { customer: string; bookings: number; salesValue: number }[] | null;
  branches: BranchRow[] | null; activity: ActivityRow[] | null; lockedUsers: number | null;
  todayTrips: { total: number; rows: TodayTrip[] } | null;
}

/** Reloads itself every `refreshSeconds` (and when the tab comes back into view). */
export const useDashboard = (enabled = true) =>
  useQuery({
    queryKey: ["admin", "dashboard"] as const,
    queryFn: () => apiRequest<DashboardData>("/dashboard"),
    enabled,
    staleTime: 20_000,
    refetchInterval: (q) => (q.state.data?.refreshSeconds ?? 60) * 1000,
    refetchOnWindowFocus: true,
  });
