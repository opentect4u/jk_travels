"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";
import { useCsrfToken } from "./auth";

export type EmployeeFileKind = "image" | "signature" | "aadhar" | "pan" | "voterId";

export interface EmployeeBranch {
  id: number;
  name: string;
  code: string;
}

/** One row of the employee table (GET /employees). */
export interface EmployeeRow {
  id: number;
  empCode: number;
  name: string;
  gender: "M" | "F";
  dob: string | null; // YYYY-MM-DD
  mobile: string;
  mobile2: string;
  email: string;
  role: "SUPERADMIN" | "ADMIN" | "EMPLOYEE" | "OTHER" | null; // null = no role assigned yet
  roleName: string | null;
  active: boolean;
  loginAllowed: boolean;
  hasImage: boolean;
  imageV: string; // changes when the photo changes (cache-buster for the thumbnail)
  branches: EmployeeBranch[];
  isSelf: boolean;
  canEdit: boolean;
  /** Encrypted id for URLs (added in the browser, see lib/utils/idToken.ts). */
  ref: string;
}

/** Everything the form and the view dialog need (GET /employees/:id). */
export interface EmployeeDetail {
  id: number;
  empCode: number;
  name: string;
  gender: "M" | "F";
  dob: string | null;
  mobile: string;
  mobile2: string;
  email: string;
  roleId: number | null;
  role: EmployeeRow["role"];
  roleName: string | null;
  permanentAddress: string;
  presentAddress: string;
  aadharNo: string;
  panNo: string;
  voterIdNo: string;
  active: boolean;
  loginAllowed: boolean;
  joinDate: string;
  hasImage: boolean;
  hasAadhar: boolean;
  hasPan: boolean;
  hasVoterId: boolean;
  hasSignature: boolean;
  branches: EmployeeBranch[];
  isSelf: boolean;
  canEdit: boolean;
  canEditCode: boolean;
}

export interface EmployeeFormOptions {
  branches: EmployeeBranch[];
  /** Branch mode: the employee can only be attached to the active branch. */
  branchesLocked: boolean;
  roles: { roleId: number; code: string; name: string; level: number }[];
  nextEmpCode: number;
  canEditCode: boolean;
  codeRange: { min: number; max: number };
  passwordMinLength: number;
  files: Record<EmployeeFileKind, { label: string; maxBytes: number; extensions: string[] }>;
}

export const employeeKeys = {
  all: ["admin", "employees"] as const,
  detail: (id: number) => ["admin", "employees", "detail", id] as const,
  options: ["admin", "employees", "form-options"] as const,
};

/** Loaded fresh on every visit and never refetched under the user's hands (a half-edited form must not be overwritten). */
export const useEmployee = (id: number | null) =>
  useQuery({ queryKey: employeeKeys.detail(id ?? 0), queryFn: () => apiRequest<EmployeeDetail>(`/employees/${id}`), enabled: id !== null, retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

/** Roles, branches, the next employee code... Always fresh: the "next code" changes whenever someone is added. */
export const useEmployeeFormOptions = () =>
  useQuery({ queryKey: employeeKeys.options, queryFn: () => apiRequest<EmployeeFormOptions>("/employees/form-options"), gcTime: 0, staleTime: 0, refetchOnWindowFocus: false });

/** A saved file as a Blob (fetched with the session cookie). Throws if there is none or it is missing on the server. */
export async function fetchEmployeeFile(id: number, kind: EmployeeFileKind): Promise<Blob> {
  const res = await fetch(`/api/employees/${id}/files/${kind}`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}

/** Open a saved file in a new tab WITHOUT putting the employee id in a visible address. */
export async function openEmployeeFile(id: number, kind: EmployeeFileKind) {
  const tab = window.open("", "_blank"); // opened inside the click so the browser does not treat it as a pop-up
  try {
    const url = URL.createObjectURL(await fetchEmployeeFile(id, kind));
    if (tab) tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** Create (no id) or update (id). `body` is multipart FormData built by the form (fields + files + the RSA-encrypted password). */
export function useSaveEmployee(id?: number) {
  const qc = useQueryClient();
  const csrf = useCsrfToken();
  return useMutation({
    mutationFn: async (body: FormData) =>
      apiRequest<{ id: number; empCode?: number }>(id ? `/employees/${id}` : "/employees", { method: id ? "PUT" : "POST", body, headers: { "X-CSRF-Token": await csrf() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: employeeKeys.all }),
  });
}
