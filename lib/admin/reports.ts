"use client";

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";

/** Report > any report (backend: services/report.service.js). */
export type ColumnType = "text" | "date" | "int" | "money" | "decimal";
export interface ReportColumn { key: string; header: string; type: ColumnType; total?: boolean; hide?: "md" | "lg" | "xl" }
export type ReportFilter =
  | { key: string; type: "dateRange"; label: string; default: "fy" | "month" | "none"; defaultValue: { from: string; to: string } }
  | { key: string; type: "id"; label: string; source: string; options: { value: string; label: string }[] }
  | { key: string; type: "enum"; label: string; options: { value: string; label: string }[]; defaultValue: string; noAll?: boolean };
export interface ReportMeta {
  key: string; group: string; groupLabel: string; title: string; description: string; filters: ReportFilter[]; columns: ReportColumn[];
  defaultSort: string; defaultDir: "asc" | "desc"; canExport: boolean; maxExportRows: number; today: string;
}
export type ReportRow = Record<string, string | number | null>;

export const useReportMeta = (key: string) =>
  useQuery({ queryKey: ["admin", "report-meta", key] as const, queryFn: () => apiRequest<ReportMeta>(`/reports/${key}/meta`), staleTime: 5 * 60_000, retry: false });

/** Downloads the report (every row matching `params`) as Excel or PDF. */
export async function downloadReport(key: string, format: "xlsx" | "pdf", params: Record<string, string>) {
  const qs = new URLSearchParams({ ...params, format });
  const res = await fetch(`/api/reports/${key}/export?${qs.toString()}`, { credentials: "same-origin" });
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? "Could not prepare the download. Please try again.");
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `${key}.${format}`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
