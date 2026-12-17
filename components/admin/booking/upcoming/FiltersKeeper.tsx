"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { Filters } from "./FilterBar";

/**
 * Holds the booking list filters above the tab pages (it lives in the booking/list layout), so they survive a switch between tabs
 * and are forgotten when the user leaves the booking lists. null = untouched (the screen then uses the defaults).
 */
type Kept = Record<string, Filters>;
const Ctx = createContext<[Kept, (key: string, f: Filters | null) => void]>([{}, () => {}]);

export function FiltersKeeper({ children }: { children: ReactNode }) {
  const [kept, setKept] = useState<Kept>({});
  // each tab keeps its own filters (and dates), because every tab opens with its own date frame
  const set = (key: string, f: Filters | null) => setKept((k) => { const n = { ...k }; if (f) n[key] = f; else delete n[key]; return n; });
  return <Ctx.Provider value={[kept, set]}>{children}</Ctx.Provider>;
}

/** The kept filters of one screen / tab (null = untouched: the screen uses its defaults). */
export function useKeptFilters(key = "default"): [Filters | null, (f: Filters | null) => void] {
  const [kept, set] = useContext(Ctx);
  return [kept[key] ?? null, (f) => set(key, f)];
}
