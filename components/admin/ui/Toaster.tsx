"use client";

import { useState } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { useToasts } from "@/lib/toast/hooks";
import { toast, type ToastItem, type ToastKind } from "@/lib/toast/toast";
import { cn } from "@/lib/utils/cn";

/** Static class names per kind (Tailwind needs them written out in full). */
const LOOK: Record<ToastKind, { icon: typeof CircleCheck; label: string; card: string; badge: string; title: string; bar: string; close: string }> = {
  success: {
    icon: CircleCheck, label: "Success",
    card: "bg-gradient-to-r from-emerald-50 via-white to-white ring-emerald-200/80 shadow-[0_20px_50px_-12px_rgba(16,185,129,0.45)]",
    badge: "bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-emerald-500/40", title: "text-emerald-900", bar: "bg-emerald-500", close: "hover:bg-emerald-100 hover:text-emerald-800",
  },
  error: {
    icon: CircleAlert, label: "Something went wrong",
    card: "bg-gradient-to-r from-rose-50 via-white to-white ring-rose-200/80 shadow-[0_20px_50px_-12px_rgba(244,63,94,0.45)]",
    badge: "bg-gradient-to-br from-rose-400 to-rose-600 shadow-rose-500/40", title: "text-rose-900", bar: "bg-rose-500", close: "hover:bg-rose-100 hover:text-rose-800",
  },
  warning: {
    icon: TriangleAlert, label: "Please note",
    card: "bg-gradient-to-r from-amber-50 via-white to-white ring-amber-200/80 shadow-[0_20px_50px_-12px_rgba(245,158,11,0.45)]",
    badge: "bg-gradient-to-br from-amber-400 to-amber-600 shadow-amber-500/40", title: "text-amber-900", bar: "bg-amber-500", close: "hover:bg-amber-100 hover:text-amber-800",
  },
  info: {
    icon: Info, label: "Information",
    card: "bg-gradient-to-r from-sky-50 via-white to-white ring-sky-200/80 shadow-[0_20px_50px_-12px_rgba(14,165,233,0.45)]",
    badge: "bg-gradient-to-br from-sky-400 to-sky-600 shadow-sky-500/40", title: "text-sky-900", bar: "bg-sky-500", close: "hover:bg-sky-100 hover:text-sky-800",
  },
};

/**
 * One toast. A thin bar at the bottom runs down its time; when it ends the toast slides away. Hovering (or focusing) the toast pauses the bar,
 * so the message can be read in peace. The ✕ closes it at once.
 */
function ToastCard({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const look = LOOK[item.kind];
  const Icon = look.icon;
  const close = () => { if (leaving) return; setLeaving(true); setTimeout(() => toast.dismiss(item.id), 200); };
  return (
    <div role={item.kind === "error" ? "alert" : "status"} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      className={cn("pointer-events-auto relative w-full max-w-[26rem] overflow-hidden rounded-2xl ring-1 backdrop-blur", look.card, leaving ? "toast-out" : "toast-in")}>
      <div className="flex items-start gap-3.5 px-4 pb-4 pt-3.5">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-lg", look.badge)}><Icon className="size-5" strokeWidth={2.4} aria-hidden /></span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className={cn("text-[15px] font-extrabold leading-tight tracking-tight", look.title)}>{item.title ?? look.label}</p>
          <p className="mt-1 break-words text-sm leading-snug text-slate-600">{item.message}</p>
        </div>
        <button type="button" onClick={close} aria-label="Close notification" className={cn("-mr-1 grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition-colors", look.close)}><X className="size-4" aria-hidden /></button>
      </div>
      {item.duration > 0 && (
        <span aria-hidden className="absolute inset-x-0 bottom-0 block h-1 bg-slate-900/5">
          <span className={cn("toast-bar block h-full origin-left", look.bar)} style={{ animationDuration: `${item.duration}ms`, animationPlayState: paused ? "paused" : "running" }} onAnimationEnd={close} />
        </span>
      )}
    </div>
  );
}

/** The toasts of the whole admin portal, bottom right. Mounted once in the admin layout; raise a toast with `toast.success(...)` from lib/toast/toast. */
export function Toaster() {
  const items = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-4 right-4 z-[100] flex flex-col items-end gap-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[26rem]">
      {items.map((t) => <ToastCard key={t.id} item={t} />)}
    </div>
  );
}
