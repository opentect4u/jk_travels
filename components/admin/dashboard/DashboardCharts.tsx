"use client";

import { useState } from "react";
import { cn } from "@/lib/utils/cn";

/** Chart colours: the first two validated categorical slots (blue, orange) on the white card surface. */
export const SERIES = { one: "#257de0", two: "#f47230" } as const;

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const compact = (n: number) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(1)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} L` : n >= 1e3 ? `₹${(n / 1e3).toFixed(1)} K` : inr(n));
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const weekday = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" });
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

/** A small tooltip that follows the hovered / focused bar. */
function Tip({ children, left }: { children: React.ReactNode; left: number }) {
  return (
    <div role="tooltip" className="pointer-events-none absolute -top-2 z-10 w-max max-w-48 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg" style={{ left: `${left}%` }}>
      {children}
    </div>
  );
}

/** Bookings per trip day: one series (live bookings), today marked; cancelled shown in the tooltip and the table. */
export function BookingsChart({ data, today }: { data: { day: string; live: number; cancelled: number }[]; today: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.live));
  const H = 140;
  return (
    <div>
      <div className="relative" onMouseLeave={() => setHover(null)}>
        {hover !== null && (
          <Tip left={((hover + 0.5) / data.length) * 100}>
            <p className="font-semibold">{weekday(data[hover].day)}, {dayLabel(data[hover].day)}{data[hover].day === today ? " (today)" : ""}</p>
            <p>{data[hover].live} booking{data[hover].live === 1 ? "" : "s"}{data[hover].cancelled ? ` · ${data[hover].cancelled} cancelled` : ""}</p>
          </Tip>
        )}
        <div className="flex items-end gap-0.5 border-b border-slate-200" style={{ height: H }} aria-hidden>
          {data.map((d, i) => (
            <button
              type="button" key={d.day} tabIndex={-1} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
              className="group flex h-full min-w-0 flex-1 cursor-default items-end justify-center"
            >
              <span
                className={cn("block w-full max-w-6 rounded-t transition-opacity", hover !== null && hover !== i && "opacity-50", d.day > today && "opacity-60")}
                style={{ height: d.live ? Math.max(3, (d.live / max) * (H - 6)) : 0, background: SERIES.one }}
              />
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex gap-0.5 text-[10px] text-slate-500" aria-hidden>
          {data.map((d, i) => (
            <span key={d.day} className={cn("relative min-w-0 flex-1 text-center", d.day === today && "font-bold text-slate-900")}>
              {/* the label may be wider than its bar: it is centred on the bar and allowed to overflow */}
              <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{d.day === today ? "Today" : i % 4 === 1 ? dayLabel(d.day) : ""}</span>
              &nbsp;
            </span>
          ))}
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">Past days in full colour, the coming days lighter. Highest day: {max} booking{max === 1 ? "" : "s"}.</p>
      <table className="sr-only">
        <caption>Bookings per trip day</caption>
        <thead><tr><th>Day</th><th>Bookings</th><th>Cancelled</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.live}</td><td>{d.cancelled}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

/** Sales and purchase invoiced per month: grouped bars on one axis, with a legend (two series). */
export function MoneyChart({ data, sales, purchase }: { data: { month: string; sales: number; purchase: number }[]; sales: boolean; purchase: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(sales ? d.sales : 0, purchase ? d.purchase : 0)));
  const H = 140;
  const bar = (v: number, color: string) => <span className="block w-full max-w-5 rounded-t" style={{ height: v ? Math.max(3, (v / max) * (H - 6)) : 0, background: color }} />;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-600">
        {sales && <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES.one }} />Sales invoiced</span>}
        {purchase && <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES.two }} />Purchase invoiced</span>}
      </div>
      <div className="relative" onMouseLeave={() => setHover(null)}>
        {hover !== null && (
          <Tip left={((hover + 0.5) / data.length) * 100}>
            <p className="font-semibold">{monthLabel(data[hover].month)}</p>
            {sales && <p>Sales {inr(data[hover].sales)}</p>}
            {purchase && <p>Purchase {inr(data[hover].purchase)}</p>}
          </Tip>
        )}
        <div className="flex items-end gap-3 border-b border-slate-200" style={{ height: H }} aria-hidden>
          {data.map((d, i) => (
            <div key={d.month} onMouseEnter={() => setHover(i)} className={cn("flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 transition-opacity", hover !== null && hover !== i && "opacity-50")}>
              {sales && bar(d.sales, SERIES.one)}
              {purchase && bar(d.purchase, SERIES.two)}
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-3 text-[10px] text-slate-500" aria-hidden>
          {data.map((d) => <span key={d.month} className="min-w-0 flex-1 truncate text-center">{monthLabel(d.month)}</span>)}
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">Highest month: {compact(max)}. Cancelled invoices are not counted.</p>
      <table className="sr-only">
        <caption>Invoiced per month</caption>
        <thead><tr><th>Month</th>{sales && <th>Sales</th>}{purchase && <th>Purchase</th>}</tr></thead>
        <tbody>{data.map((d) => <tr key={d.month}><td>{d.month}</td>{sales && <td>{d.sales}</td>}{purchase && <td>{d.purchase}</td>}</tr>)}</tbody>
      </table>
    </div>
  );
}
