"use client";

import type { ReactNode } from "react";
import type { Operation } from "@/config/permissions";
import { useCan } from "@/lib/admin/permissions";

/** Shows its content only to a user who has the permission: <Can page="suppliers" op="add"><AddButton /></Can>. (The backend refuses the request anyway.) */
export function Can({ page, op = "view", children }: { page: string; op?: Operation; children: ReactNode }) {
  const can = useCan();
  return can(page, op) ? <>{children}</> : null;
}
