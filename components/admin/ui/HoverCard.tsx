"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils/cn";

/**
 * Hover (and keyboard focus) card: the trigger shows a short text, the card shows the whole story.
 * The card is drawn in <body> (position: fixed) so a table's scroll area cannot clip it, flips above the trigger when there is no room
 * below, stays open while the pointer is on it (so phone links in it can be clicked) and closes on Esc, scroll or leaving.
 */
export function HoverCard({ children, card, className, label }: { children: ReactNode; card: ReactNode; className?: string; label: string }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();

  const open = useCallback((delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { if (trigger.current) setAnchor(trigger.current.getBoundingClientRect()); }, delay);
  }, []);
  const close = useCallback((delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setAnchor(null); setPlace(null); }, delay);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  // once the card is drawn (hidden), measure it and put it under the trigger, or above it when it would run off the screen
  useLayoutEffect(() => {
    if (!anchor || !box.current) return;
    const { width, height } = box.current.getBoundingClientRect();
    const gap = 8, m = 12;
    const left = Math.max(m, Math.min(anchor.left, window.innerWidth - width - m));
    const below = anchor.bottom + gap;
    const top = below + height > window.innerHeight - m && anchor.top - gap - height > m ? anchor.top - gap - height : Math.max(m, Math.min(below, window.innerHeight - height - m));
    setPlace({ top, left });
  }, [anchor]);

  useEffect(() => {
    if (!anchor) return;
    const off = () => { clearTimeout(timer.current); setAnchor(null); setPlace(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") off(); };
    window.addEventListener("scroll", off, true);
    window.addEventListener("resize", off);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("scroll", off, true); window.removeEventListener("resize", off); window.removeEventListener("keydown", esc); };
  }, [anchor]);

  return (
    <div ref={trigger} tabIndex={0} aria-label={label} aria-describedby={anchor ? id : undefined} className={cn("min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand/40", className)}
      onMouseEnter={() => open(180)} onMouseLeave={() => close(140)} onFocus={() => open(0)} onBlur={() => close(120)}>
      {children}
      {anchor && createPortal(
        <div ref={box} id={id} role="tooltip" onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={() => close(140)}
          style={{ position: "fixed", top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? "visible" : "hidden" }}
          className="z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border-t-4 border-brand bg-sky-50 p-4 text-left text-sm font-normal normal-case tracking-normal text-slate-700 shadow-[0_24px_60px_-10px_rgba(15,23,42,0.5),0_10px_24px_-6px_rgba(15,23,42,0.35)] ring-1 ring-slate-400/50">
          {card}
        </div>, document.body)}
    </div>
  );
}

/** Title strip of a card. */
export const CardTitle = ({ icon, children }: { icon?: ReactNode; children: ReactNode }) => (
  <p className="mb-3 flex items-center gap-2 border-b border-sky-200 pb-2.5 text-[11px] font-bold uppercase tracking-wider text-brand">{icon}{children}</p>
);

/** One "label: value" line; nothing is drawn for an empty value unless `always` (then a dash). */
export function CardRow({ label, children, mono, always }: { label: string; children?: ReactNode; mono?: boolean; always?: boolean }) {
  const empty = children === null || children === undefined || children === false || children === "";
  if (empty && !always) return null;
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 py-1">
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      <dd className={cn("min-w-0 whitespace-pre-line break-words font-medium text-slate-900", mono && "font-mono")}>{empty ? <span className="text-slate-300">—</span> : children}</dd>
    </div>
  );
}
