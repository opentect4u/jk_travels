"use client";

import { useSyncExternalStore } from "react";
import { getToasts, subscribeToasts, toast, type ToastItem } from "./toast";

const EMPTY: ToastItem[] = [];
const serverSnapshot = () => EMPTY;
/** The toasts on screen (used by the <Toaster />). */
export const useToasts = () => useSyncExternalStore(subscribeToasts, getToasts, serverSnapshot);
/** The same `toast` object, for components that prefer a hook. */
export const useToast = () => toast;
