"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** false while the server renders and during the browser's FIRST (hydrating) render, true afterwards. */
export const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);

/**
 * The current page address for UI that depends on it (active menu item, breadcrumbs).
 * Returns "" until the page has hydrated: what the server renders (a shared shell of a dynamic route does not know the real address)
 * and the browser's first render are then identical, so React never reports a hydration mismatch; the real address follows immediately.
 */
export function useAppPathname() {
  const pathname = usePathname();
  return useHydrated() ? pathname : "";
}
