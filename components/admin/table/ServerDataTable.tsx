"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Inbox, Loader2, RotateCw, Search, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { adminTable } from "@/config/admin-table";
import { ApiError } from "@/lib/api/client";
import { useServerTable, type ListResponse } from "@/lib/admin/useServerTable";
import { cn } from "@/lib/utils/cn";
import { PageNav, Pagination, RowsInfo } from "./Pagination";

export interface Column<T> {
  /** Unique id of the column. Without `cell`, row[key] is shown. */
  key: string;
  header: ReactNode;
  /** Click the header to sort. The value sent to the backend is `sortKey` (default: `key`) - it must be in the backend's sortable list. */
  sortable?: boolean;
  sortKey?: string;
  align?: "left" | "center" | "right";
  /** Hide the column on screens narrower than this breakpoint (it is still searchable). */
  hideBelow?: "sm" | "md" | "lg" | "xl";
  /** Hide the column on screens at least this wide (a wide screen shows split columns instead of this merged one). */
  hideFrom?: "xl" | "2xl";
  /** Show the column only on screens at least this wide. */
  showFrom?: "2xl";
  /** Tailwind width class for the column (e.g. "w-[24%]" or "w-28"). Columns without one share the remaining space equally. */
  width?: string;
  className?: string;
  cell?: (row: T) => ReactNode;
}

interface Props<T> {
  /** Cache key and the backend list endpoint, e.g. queryKey="branches" endpoint="/branches". */
  queryKey: string;
  endpoint: string;
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  defaultSort: string;
  defaultDir?: "asc" | "desc";
  searchPlaceholder?: string;
  /** Buttons shown on the right of the search box (e.g. "Add branch"). */
  toolbar?: ReactNode;
  emptyTitle?: string;
  emptyHint?: string;
  /** false = the endpoint does not exist yet: nothing is requested and `disabledMessage` is shown. */
  enabled?: boolean;
  disabledMessage?: string;
  /** Post-process each fetched page of rows (keep the function stable: define it outside the component). */
  transformRows?: (rows: T[]) => Promise<T[]>;
  /** Extra filters sent with every request, e.g. { vehicleTypeId: "3" } (keep the object stable with useMemo). Changing them goes back to page 1. */
  extra?: Record<string, string>;
  /** Re-fetch the page every this many seconds while it is open. */
  refetchSeconds?: number;
  /** Extra classes for a row (e.g. a colour tint). */
  rowClassName?: (row: T) => string | undefined;
  /** Tighter cell padding, for tables with many columns. */
  dense?: boolean;
  /** A closing row under the rows of the page (e.g. totals): receives the whole response, so it may use fields the endpoint adds. Return a <tr>. */
  footer?: (data: ListResponse<T> & Record<string, unknown>) => ReactNode;
}

const visible = (c: { hideBelow?: keyof typeof hideClass; hideFrom?: "xl" | "2xl"; showFrom?: "2xl" }) =>
  cn(c.hideBelow && hideClass[c.hideBelow], c.hideFrom === "xl" && "xl:hidden", c.hideFrom === "2xl" && "2xl:hidden", c.showFrom && "hidden 2xl:table-cell");
const hideClass = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell" } as const;
const alignClass = { left: "text-left", center: "text-center", right: "text-right" } as const;

/**
 * THE data table of the admin portal. A page only describes its columns and names the endpoint; paging, sorting, search,
 * loading and error states, and the URL state all live here. Rows come from the backend one page at a time.
 */
export function ServerDataTable<T>({ queryKey, endpoint, columns, rowKey, defaultSort, defaultDir, searchPlaceholder = "Search…", toolbar, emptyTitle = "No records found", emptyHint, enabled = true, disabledMessage = "This list is not connected to the backend yet.", transformRows, extra, refetchSeconds, rowClassName, dense, footer }: Props<T>) {
  const { params, update, query, data, isInitialLoading, isRefreshing } = useServerTable<T>({ queryKey, endpoint, defaultSort, defaultDir, enabled, transformRows, extra, refetchSeconds });

  // search box: typing is instant, the request is sent after a short pause
  const [text, setText] = useState(params.search);
  const lastSent = useRef(params.search);
  useEffect(() => {
    if (params.search !== lastSent.current) { lastSent.current = params.search; setText(params.search); } // URL changed from outside (Back button)
  }, [params.search]);
  useEffect(() => {
    if (text.trim() === lastSent.current) return;
    const t = setTimeout(() => { lastSent.current = text.trim(); update({ search: text.trim() }); }, adminTable.searchDebounceMs);
    return () => clearTimeout(t);
  }, [text, update]);

  const toggleSort = (c: Column<T>) => {
    const key = c.sortKey ?? c.key;
    update(params.sort === key ? { dir: params.dir === "asc" ? "desc" : "asc" } : { sort: key, dir: "asc" });
  };
  const th = (c: Column<T>) => cn(dense ? "px-3" : "px-5", "py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500", alignClass[c.align ?? "left"], visible(c), c.width);

  const rows = data?.rows ?? [];
  const searching = params.search !== "";

  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      {/* top bar: count + rows per page on the left, search in the middle, pagination on the right */}
      <div className="border-b border-slate-100 p-4 text-sm text-slate-600">
        <div className="grid items-center gap-3 lg:grid-cols-[1fr_minmax(16rem,28rem)_1fr]">
          <div className="min-h-9 lg:justify-self-start">
            {enabled && data && <RowsInfo page={data.page} pageSize={data.pageSize} total={data.total} totalPages={data.totalPages} disabled={isRefreshing} onPage={(page) => update({ page })} onPageSize={(pageSize) => update({ pageSize })} />}
          </div>
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label="Search"
              disabled={!enabled}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-9 text-sm outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 disabled:opacity-60 [&::-webkit-search-cancel-button]:hidden"
            />
            {text && (
              <button type="button" onClick={() => setText("")} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-700">
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-center gap-2 lg:justify-self-end">
            {isRefreshing && <Loader2 className="size-4 animate-spin text-brand" aria-label="Loading" />}
            {enabled && data && <PageNav page={data.page} totalPages={data.totalPages} disabled={isRefreshing} onPage={(page) => update({ page })} label="Pagination (top)" />}
          </div>
        </div>
        {toolbar && <div className="mt-3 flex flex-wrap items-center justify-end gap-2">{toolbar}</div>}
      </div>

      {/* table */}
      <div className={cn("relative overflow-x-auto transition-opacity", isRefreshing && "opacity-60")} aria-busy={isRefreshing}>
        {isRefreshing && <div className="absolute inset-x-0 top-0 z-10 h-0.5 animate-pulse bg-brand" />}
        <table className="w-full table-fixed sm:min-w-[560px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              {columns.map((c) => {
                const key = c.sortKey ?? c.key;
                const active = params.sort === key;
                return (
                  <th key={c.key} scope="col" className={th(c)} aria-sort={c.sortable ? (active ? (params.dir === "asc" ? "ascending" : "descending") : "none") : undefined}>
                    {c.sortable ? (
                      <button type="button" onClick={() => toggleSort(c)} className={cn("inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-slate-900", active && "text-brand")}>
                        {c.header}
                        {active ? (params.dir === "asc" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />) : <ArrowUpDown className="size-3.5 opacity-40" />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!enabled ? (
              <Message colSpan={columns.length} icon={<Inbox className="size-7" />} title={disabledMessage} />
            ) : isInitialLoading ? (
              Array.from({ length: params.pageSize > 10 ? 10 : params.pageSize }, (_, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c.key} className={cn(dense ? "px-3 py-4" : "px-5 py-4", visible(c))}><div className="h-4 animate-pulse rounded bg-slate-200/80" style={{ width: `${55 + ((i * 7 + c.key.length * 11) % 40)}%` }} /></td>
                  ))}
                </tr>
              ))
            ) : query.isError && !data ? (
              <Message
                colSpan={columns.length}
                icon={<TriangleAlert className="size-7 text-amber-500" />}
                title={query.error instanceof Error ? query.error.message : "Could not load the data."}
                // a refusal (403) will not change by retrying
                action={query.error instanceof ApiError && query.error.status === 403 ? undefined : <button type="button" onClick={() => query.refetch()} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><RotateCw className="size-4" /> Try again</button>}
              />
            ) : rows.length === 0 ? (
              <Message
                colSpan={columns.length}
                icon={<Inbox className="size-7" />}
                title={searching ? "Nothing matches your search" : emptyTitle}
                hint={searching ? "Try fewer or different words." : emptyHint}
                action={searching ? <button type="button" onClick={() => { setText(""); update({ search: "" }); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Clear search</button> : undefined}
              />
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className={cn("transition-colors hover:bg-brand/[0.04]", rowClassName?.(row))}>
                  {columns.map((c) => (
                    <td key={c.key} className={cn("overflow-hidden", dense ? "px-3" : "px-5", "py-3.5 align-middle text-slate-700", alignClass[c.align ?? "left"], visible(c), c.className)}>
                      {c.cell ? c.cell(row) : (String((row as Record<string, unknown>)[c.key] ?? "") || <span className="text-slate-300">—</span>)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {footer && enabled && data && rows.length > 0 && <tfoot className="border-t-2 border-slate-200 bg-slate-50">{footer(data as ListResponse<T> & Record<string, unknown>)}</tfoot>}
        </table>
      </div>

      {enabled && data && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          totalPages={data.totalPages}
          disabled={isRefreshing}
          onPage={(page) => update({ page })}
          onPageSize={(pageSize) => update({ pageSize })}
        />
      )}
    </section>
  );
}

function Message({ colSpan, icon, title, hint, action }: { colSpan: number; icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-16">
        <div className="mx-auto grid max-w-sm place-items-center gap-2 text-center">
          <span className="mb-1 grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400">{icon}</span>
          <p className="font-semibold text-slate-800">{title}</p>
          {hint && <p className="text-sm text-slate-500">{hint}</p>}
          {action && <div className="mt-2">{action}</div>}
        </div>
      </td>
    </tr>
  );
}
