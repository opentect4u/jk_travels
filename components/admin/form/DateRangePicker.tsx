"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";

// ---- plain "YYYY-MM-DD" date arithmetic (done in UTC, so the time zone of the browser cannot move a day) ------------------------------
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const fmt = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => fmt(new Date(utc(s).getTime() + n * 86_400_000));
export const spanDays = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000) + 1;
const ymd = (y: number, m: number, d: number) => fmt(new Date(Date.UTC(y, m, d)));
const monthStart = (s: string) => `${s.slice(0, 7)}-01`;
const addMonths = (s: string, n: number) => { const d = utc(monthStart(s)); return ymd(d.getUTCFullYear(), d.getUTCMonth() + n, 1); };
const monthEnd = (s: string) => addDays(addMonths(s, 1), -1);
const show = (s: string) => (s ? s.split("-").reverse().join("-") : "—");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** First day of the financial year (1 April) that contains the day. */
const fyStart = (s: string) => { const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)); return `${m >= 4 ? y : y - 1}-04-01`; };

interface Preset { label: string; from: string; to: string }

/** The quick choices beside the calendar; a range longer than `maxDays` is cut to it (counting from its first day). */
function presets(today: string, def: { from: string; to: string }, maxDays: number): Preset[] {
  const cut = (label: string, from: string, to: string): Preset => ({ label, from, to: spanDays(from, to) > maxDays ? addDays(from, maxDays - 1) : to });
  const prev = addMonths(today, -1);
  return [
    { label: "Default", ...def },
    cut("Today", today, today),
    cut("Tomorrow", addDays(today, 1), addDays(today, 1)),
    cut("Next 7 days", today, addDays(today, 6)),
    cut("This month", monthStart(today), monthEnd(today)),
    cut("Previous month", prev, monthEnd(prev)),
    cut("Next month", addMonths(today, 1), monthEnd(addMonths(today, 1))),
    cut("Last 3 months", addDays(addMonths(today, -3), 1), today),
    cut("This FY", fyStart(today), addDays(addMonths(fyStart(today), 12), -1)),
    cut("Previous FY", addMonths(fyStart(today), -12), addDays(fyStart(today), -1)),
  ];
}

/**
 * A date frame in one control: "from → to" with ‹ › that move the whole frame by its own length, and a calendar of two months with quick choices.
 * Click a first day, then a last day. Days that would make the frame longer than `maxDays` are greyed out. Reaching the control with Tab opens the calendar.
 */
export function DateRangePicker({ from, to, onChange, today, defaultRange, maxDays, error }: {
  from: string; to: string; onChange: (from: string, to: string) => void; today: string; defaultRange: { from: string; to: string }; maxDays: number; error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => monthStart(from || today)); // first of the two shown months
  const [anchor, setAnchor] = useState<string | null>(null); // the first click, waiting for the last day
  const [hover, setHover] = useState<string | null>(null);
  const [cursor, setCursor] = useState(from || today); // the day the keyboard is on
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pointer = useRef(false);
  const quiet = useRef(false);
  const id = useId();
  const list = useMemo(() => presets(today, defaultRange, maxDays), [today, defaultRange, maxDays]);
  const valid = Boolean(from && to && to >= from);
  const frame = valid ? spanDays(from, to) : 1;

  const openCalendar = () => { setAnchor(null); setHover(null); setView(monthStart(from || today)); setCursor(from || today); setOpen(true); };
  const closeCalendar = (refocus = false) => { setOpen(false); setAnchor(null); if (refocus) { quiet.current = true; trigger.current?.focus(); quiet.current = false; } };
  const apply = (a: string, b: string) => { onChange(a, b); closeCalendar(true); };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); closeCalendar(true); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  // the keyboard's day gets the focus
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [open, cursor, view]);
  /** Moves the keyboard's day and, when it leaves the two shown months, the months with it. */
  const go = (next: string) => {
    setCursor(next);
    if (next < view) setView(monthStart(next)); else if (next > monthEnd(addMonths(view, 1))) setView(addMonths(monthStart(next), -1));
  };

  const pickDay = (d: string) => {
    if (!anchor) { setAnchor(d); setHover(null); return; }
    const [a, b] = d < anchor ? [d, anchor] : [anchor, d];
    apply(a, b);
  };
  const reachable = (d: string) => !anchor || spanDays(d < anchor ? d : anchor, d < anchor ? anchor : d) <= maxDays;
  const previewEnd = anchor ? (hover && reachable(hover) ? hover : anchor) : null;
  const [lo, hi] = anchor && previewEnd ? (previewEnd < anchor ? [previewEnd, anchor] : [anchor, previewEnd]) : valid ? [from, to] : ["", ""];

  function onGridKey(e: React.KeyboardEvent) {
    const move = (n: number) => { e.preventDefault(); go(addDays(cursor, n)); };
    if (e.key === "ArrowLeft") move(-1); else if (e.key === "ArrowRight") move(1); else if (e.key === "ArrowUp") move(-7); else if (e.key === "ArrowDown") move(7);
    else if (e.key === "PageUp" || e.key === "PageDown") { e.preventDefault(); const m = addMonths(cursor, e.key === "PageUp" ? -1 : 1); go(addDays(m, Math.min(Number(cursor.slice(8)), spanDays(m, monthEnd(m))) - 1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (reachable(cursor)) pickDay(cursor); }
    else if (e.key === "Tab") setOpen(false);
  }

  const month = (first: string) => {
    const lead = utc(first).getUTCDay(), count = spanDays(first, monthEnd(first));
    const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => addDays(first, i))];
    return (
      <div className="w-[17.5rem]">
        <p className="mb-2 text-center text-sm font-bold text-slate-900">{MONTHS[utc(first).getUTCMonth()]} {first.slice(0, 4)}</p>
        <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-slate-400">{WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}</div>
        <div role="grid" className="grid grid-cols-7" onKeyDown={onGridKey}>
          {cells.map((d, i) => {
            if (!d) return <span key={`b${i}`} />;
            const edge = d === lo || d === hi, inside = lo && d > lo && d < hi, off = !reachable(d);
            return (
              <button key={d} type="button" data-day={d} tabIndex={d === cursor ? 0 : -1} disabled={off} aria-label={show(d)} aria-pressed={edge}
                onMouseDown={(e) => e.preventDefault()} onClick={() => { setCursor(d); pickDay(d); }} onMouseEnter={() => anchor && setHover(d)}
                className={cn("grid h-9 place-items-center text-sm tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
                  edge ? "bg-brand font-bold text-white" : inside ? "bg-brand/10 text-brand" : "text-slate-700 hover:bg-slate-100",
                  edge && d === lo && "rounded-l-lg", edge && d === hi && "rounded-r-lg", d === lo && lo === hi && "rounded-lg",
                  d === today && !edge && "font-bold text-brand", off && "cursor-not-allowed text-slate-300 hover:bg-transparent")}>{Number(d.slice(8))}</button>
            );
          })}
        </div>
      </div>
    );
  };

  const shift = (dir: 1 | -1) => { if (valid) onChange(addDays(from, dir * frame), addDays(to, dir * frame)); };
  const arrow = "grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <div ref={box} className="relative flex items-center gap-1">
      <button type="button" onClick={() => shift(-1)} disabled={!valid} className={arrow} aria-label="Previous dates" title={`Move back ${frame} day${frame === 1 ? "" : "s"}`}><ChevronLeft className="size-5" aria-hidden /></button>
      <button ref={trigger} type="button" name="dateRange" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
        onMouseDown={() => { pointer.current = true; }}
        onFocus={(e) => { if (pointer.current) { pointer.current = false; return; } if (quiet.current || box.current?.contains(e.relatedTarget as Node)) return; openCalendar(); }}
        onClick={() => { pointer.current = false; if (open) closeCalendar(); else openCalendar(); }}
        className={cn("flex h-11 min-w-0 flex-1 items-center justify-center gap-2.5 rounded-xl bg-white px-3 text-sm font-semibold tabular-nums text-slate-800 ring-1 transition-shadow hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          error ? "ring-red-400" : "ring-slate-300")}>
        <CalendarDays className="size-4 shrink-0 text-slate-400" aria-hidden />
        <span>{show(from)}</span><ArrowRight className="size-4 shrink-0 text-slate-400" aria-hidden /><span>{show(to)}</span>
      </button>
      <button type="button" onClick={() => shift(1)} disabled={!valid} className={arrow} aria-label="Next dates" title={`Move ahead ${frame} day${frame === 1 ? "" : "s"}`}><ChevronRight className="size-5" aria-hidden /></button>

      {open && (
        <div id={id} role="dialog" aria-label="Choose the dates" className="menu-in absolute right-0 top-full z-40 mt-2 max-w-[calc(100vw-2rem)] overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl shadow-slate-900/15">
          <div className="flex gap-5">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <button type="button" tabIndex={-1} onClick={() => setView(addMonths(view, -1))} className={arrow} aria-label="Previous month"><ChevronLeft className="size-5" aria-hidden /></button>
                <p className="text-xs text-slate-500">{anchor ? <>Now choose the <b className="text-slate-700">last day</b> (at most {maxDays} days)</> : <>Choose the <b className="text-slate-700">first day</b></>}</p>
                <button type="button" tabIndex={-1} onClick={() => setView(addMonths(view, 1))} className={arrow} aria-label="Next month"><ChevronRight className="size-5" aria-hidden /></button>
              </div>
              <div className="flex gap-5">{month(view)}<div className="hidden sm:block">{month(addMonths(view, 1))}</div></div>
            </div>
            <ul className="hidden w-36 shrink-0 space-y-1 border-l border-slate-100 pl-4 md:block" aria-label="Quick choices">
              {list.map((p) => {
                const on = p.from === from && p.to === to;
                return <li key={p.label}><button type="button" tabIndex={-1} onClick={() => apply(p.from, p.to)} className={cn("w-full rounded-lg px-3 py-2 text-left text-sm", on ? "bg-brand/10 font-semibold text-brand" : "text-slate-700 hover:bg-slate-50")}>{p.label}</button></li>;
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
