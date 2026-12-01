"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface Ctx {
  labels: Record<string, string>;
  setLabel: (path: string, label: string | null) => void;
}
const BreadcrumbContext = createContext<Ctx>({ labels: {}, setLabel: () => {} });

/** Lets a page with dynamic content name its own crumb (the breadcrumb bar lives in AdminShell, outside the page). */
export function BreadcrumbProvider({ children }: { children: ReactNode }) {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const setLabel = useCallback((path: string, label: string | null) => {
    setLabels((cur) => {
      if (label === null) {
        if (!(path in cur)) return cur;
        const { [path]: _removed, ...rest } = cur; // eslint-disable-line @typescript-eslint/no-unused-vars
        return rest;
      }
      return cur[path] === label ? cur : { ...cur, [path]: label };
    });
  }, []);
  const value = useMemo(() => ({ labels, setLabel }), [labels, setLabel]);
  return <BreadcrumbContext.Provider value={value}>{children}</BreadcrumbContext.Provider>;
}

export const useBreadcrumbLabels = () => useContext(BreadcrumbContext).labels;

/**
 * In a page:  useBreadcrumbLabel("/admin/master/companies/12", branch?.name)
 * replaces that URL part's crumb ("#12") with the name once it is known; nothing when the label is undefined.
 */
export function useBreadcrumbLabel(path: string, label: string | undefined) {
  const { setLabel } = useContext(BreadcrumbContext);
  useEffect(() => {
    if (!label) return;
    setLabel(path, label);
    return () => setLabel(path, null);
  }, [path, label, setLabel]);
}
