"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { Filters } from "./FilterBar";

/**
 * Holds the booking list filters above the tab pages (it lives in the booking/list layout), so they survive a switch between tabs
 * and are forgotten when the user leaves the booking lists. null = untouched (the screen then uses the defaults).
 */
const Ctx = createContext<[Filters | null, (f: Filters | null) => void]>([null, () => {}]);

export function FiltersKeeper({ children }: { children: ReactNode }) {
  const state = useState<Filters | null>(null);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export const useKeptFilters = () => useContext(Ctx);
