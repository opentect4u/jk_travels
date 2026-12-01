"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { adminTable } from "@/config/admin-table";
import { cn } from "@/lib/utils/cn";

/** [1, "…", 4, 5, 6, "…", 20]: always the first, last and current pages with one neighbour on each side. */
function pageWindow(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, current - 1, current, current + 1].filter((p) => p >= 1 && p <= total));
  const pages = [...set].sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  pages.forEach((p, i) => {
    if (i && p - pages[i - 1] > 1) out.push("…");
    out.push(p);
  });
  return out;
}

interface Props {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  disabled?: boolean;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}

const btn = "grid size-9 place-items-center rounded-lg text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40";

type PageProps = Props;

/** "Showing 11–20 of 57" + the rows-per-page choice. */
export function RowsInfo({ page, pageSize, total, onPageSize }: PageProps) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
      <p aria-live="polite">
        Showing <b className="text-slate-900">{from}–{to}</b> of <b className="text-slate-900">{total.toLocaleString("en-IN")}</b>
      </p>
      <label className="flex items-center gap-2">
        Rows
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-800 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        >
          {adminTable.pageSizes.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
    </div>
  );
}

/** The page buttons (first / previous / numbers / next / last); nothing when there is one page only. `label` tells the two copies (top, bottom) apart for screen readers. */
export function PageNav({ page, totalPages, disabled, onPage, label = "Pagination" }: Pick<PageProps, "page" | "totalPages" | "disabled" | "onPage"> & { label?: string }) {
  const go = (p: number) => onPage(Math.min(Math.max(p, 1), totalPages));
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={label} className="flex items-center justify-center gap-1">
      <button type="button" className={cn(btn, "text-slate-600 hover:bg-slate-100")} disabled={disabled || page <= 1} onClick={() => go(1)} aria-label="First page"><ChevronsLeft className="size-4" /></button>
      <button type="button" className={cn(btn, "text-slate-600 hover:bg-slate-100")} disabled={disabled || page <= 1} onClick={() => go(page - 1)} aria-label="Previous page"><ChevronLeft className="size-4" /></button>
      {pageWindow(page, totalPages).map((p, i) =>
        p === "…" ? (
          <span key={`gap-${i}`} className="grid size-9 place-items-center text-slate-400" aria-hidden>…</span>
        ) : (
          <button key={p} type="button" disabled={disabled} onClick={() => go(p)} aria-label={`Page ${p}`} aria-current={p === page ? "page" : undefined} className={cn(btn, p === page ? "bg-brand text-white" : "text-slate-700 hover:bg-slate-100")}>
            {p}
          </button>
        ),
      )}
      <button type="button" className={cn(btn, "text-slate-600 hover:bg-slate-100")} disabled={disabled || page >= totalPages} onClick={() => go(page + 1)} aria-label="Next page"><ChevronRight className="size-4" /></button>
      <button type="button" className={cn(btn, "text-slate-600 hover:bg-slate-100")} disabled={disabled || page >= totalPages} onClick={() => go(totalPages)} aria-label="Last page"><ChevronsRight className="size-4" /></button>
    </nav>
  );
}

/** The footer: count + rows-per-page on the left, page buttons on the right. Purely presentational; the table owns the state. */
export function Pagination(props: Props) {
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/60 px-5 py-3 text-sm text-slate-600 sm:flex-row">
      <RowsInfo {...props} />
      <PageNav page={props.page} totalPages={props.totalPages} disabled={props.disabled} onPage={props.onPage} label="Pagination (bottom)" />
    </div>
  );
}
