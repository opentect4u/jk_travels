/**
 * The global toast (notification) store. Nothing here needs React context, so a toast can be raised from anywhere:
 *   import { toast } from "@/lib/toast/toast";   toast.success("Saved."); toast.error("Could not save.");
 * or inside a component: const toast = useToast() (from "@/lib/toast/hooks").
 * Every non-GET call made through apiRequest (save, edit, update, delete, allot, assign, send ...) raises its own success / error toast
 * (see lib/api/client.ts and lib/toast/messages.ts), so a page normally does not call these itself.
 */
export type ToastKind = "success" | "error" | "warning" | "info";
export interface ToastItem { id: number; kind: ToastKind; message: string; title?: string; duration: number }
export interface ToastOptions { title?: string; /** milliseconds on screen; 0 = until it is closed */ duration?: number }

const DURATION: Record<ToastKind, number> = { success: 4000, info: 4000, warning: 6000, error: 7000 };
const MAX_VISIBLE = 4;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(kind: ToastKind, message: string, options: ToastOptions = {}): number {
  const text = message.trim();
  if (!text || typeof window === "undefined") return 0;
  // the same message raised twice at once (e.g. two parts of one action) is shown once
  const same = items.find((t) => t.kind === kind && t.message === text);
  if (same) return same.id;
  const item: ToastItem = { id: nextId++, kind, message: text, title: options.title, duration: options.duration ?? DURATION[kind] };
  items = [...items, item].slice(-MAX_VISIBLE);
  emit();
  return item.id;
}

export const toast = {
  success: (message: string, options?: ToastOptions) => push("success", message, options),
  error: (message: string, options?: ToastOptions) => push("error", message, options),
  warning: (message: string, options?: ToastOptions) => push("warning", message, options),
  info: (message: string, options?: ToastOptions) => push("info", message, options),
  dismiss: (id: number) => { items = items.filter((t) => t.id !== id); emit(); },
  clear: () => { items = []; emit(); },
};

/** For the hooks in ./hooks.ts. */
export const subscribeToasts = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getToasts = () => items;
