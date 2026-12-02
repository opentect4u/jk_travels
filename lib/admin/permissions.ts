"use client";

import { useCallback } from "react";
import { hasPermission, type Operation } from "@/config/permissions";
import { useSession } from "./auth";

/** `const can = useCan(); can("suppliers", "edit")` - does the signed-in user have this permission? (false until the session is known) */
export function useCan() {
  const permissions = useSession().data?.permissions;
  return useCallback((page: string, op: Operation = "view") => hasPermission(permissions, page, op), [permissions]);
}
