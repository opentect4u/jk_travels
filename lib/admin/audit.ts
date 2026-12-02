"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

export type AuditAction = "LOGIN" | "LOGOUT" | "LOGIN_FAILED" | "CLICK" | "VIEW" | "EDIT" | "CREATE" | "UPDATE" | "DELETE" | "ERROR" | "SYSTEM";
export type AuditLevel = "INFO" | "WARN" | "ERROR";

/** One row of the audit trail (GET /audit). */
export interface AuditRow {
  id: number;
  actionType: AuditAction;
  level: AuditLevel;
  userId: number | null;
  userName: string | null;
  roleName: string | null;
  narration: string;
  module: string | null;
  pagePath: string | null;
  httpMethod: string | null;
  apiPath: string | null;
  statusCode: number | null;
  errorCode: string | null;
  errorDetail: string | null;
  ip: string | null;
  createdAt: string;
  createdBy: string;
  deleted: boolean;
  deletedAt: string | null;
  deletedBy: string | null;
}

/** Soft delete: the record stays (flagged with who / when / why); the reason is required. */
export function useDeleteAuditRecord() {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: number; reason: string }) =>
      apiRequest<{ deleted: boolean }>(`/audit/${id}`, { method: "DELETE", body: JSON.stringify({ reason }), headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "audit-trail"] }),
  });
}
