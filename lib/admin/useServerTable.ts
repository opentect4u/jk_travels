"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { adminTable } from "@/config/admin-table";
import { apiRequest } from "@/lib/api/client";

/** What every list endpoint of the backend returns (utils/listQuery.js). */
export interface ListResponse<T> {
  rows: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  sort: string;
  dir: "asc" | "desc";
  search: string;
}

export interface TableParams {
  page: number;
  pageSize: number;
  sort: string;
  dir: "asc" | "desc";
  search: string;
}

interface Options<T> {
  /** Cache key (also the first thing invalidated after a save): ["admin", queryKey, "list", params]. */
  queryKey: string;
  /** Backend list endpoint relative to /api, e.g. "/branches". */
  endpoint: string;
  defaultSort: string;
  defaultDir?: "asc" | "desc";
  enabled?: boolean;
  /** Runs on every page of rows after it is fetched (e.g. to add encrypted id tokens). The result is what gets cached. */
  transformRows?: (rows: T[]) => Promise<T[]>;
  /** Extra filters sent with every request (e.g. { vehicleTypeId: "3" }); empty values are left out. Changing them goes back to page 1. */
  extra?: Record<string, string>;
  /** Ask the server again every this many seconds while the page is open (e.g. a list whose colours depend on the clock). */
  refetchSeconds?: number;
}

const toPositiveInt = (v: string | null, fallback: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/**
 * Server-side table state. page / pageSize / sort / dir / search live in the URL (?page=2&size=25&sort=name&dir=desc&q=abc),
 * so refresh, Back and shared links keep the same view. Every change fetches ONLY that page from the backend; the previous
 * page stays visible until the new one arrives, and the next page is fetched in the background.
 * Because the key starts with "admin", switching Global/branch scope throws these caches away and reloads them.
 */
export function useServerTable<T>({ queryKey, endpoint, defaultSort, defaultDir = "asc", enabled = true, transformRows, extra, refetchSeconds }: Options<T>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qc = useQueryClient();

  const params: TableParams = useMemo(() => {
    const size = toPositiveInt(searchParams.get("size"), adminTable.defaultPageSize);
    return {
      page: toPositiveInt(searchParams.get("page"), 1),
      pageSize: (adminTable.pageSizes as readonly number[]).includes(size) ? size : adminTable.defaultPageSize,
      sort: searchParams.get("sort") || defaultSort,
      dir: (searchParams.get("dir") || defaultDir) === "desc" ? "desc" : "asc",
      search: searchParams.get("q") ?? "",
    };
  }, [searchParams, defaultSort, defaultDir]);

  /** Change some params (anything else in the URL, like ?saved=, is kept). Changing size / sort / search goes back to page 1. */
  const update = useCallback(
    (patch: Partial<TableParams>) => {
      const next = new URLSearchParams(searchParams.toString());
      const merged = { ...params, ...patch };
      if (!("page" in patch)) merged.page = 1;
      const set = (key: string, value: string | number, isDefault: boolean) => (isDefault ? next.delete(key) : next.set(key, String(value)));
      set("page", merged.page, merged.page === 1);
      set("size", merged.pageSize, merged.pageSize === adminTable.defaultPageSize);
      set("sort", merged.sort, merged.sort === defaultSort && merged.dir === defaultDir);
      set("dir", merged.dir, merged.sort === defaultSort && merged.dir === defaultDir);
      set("q", merged.search, merged.search === "");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, searchParams, router, pathname, defaultSort, defaultDir],
  );

  // the extra filters as one stable string (so a new object with the same values does not refetch)
  const extraKey = useMemo(() => JSON.stringify(Object.entries(extra ?? {}).filter(([, v]) => v !== "").sort()), [extra]);

  const fetchPage = useCallback(
    (p: TableParams) => {
      const qs = new URLSearchParams({ page: String(p.page), pageSize: String(p.pageSize), sort: p.sort, dir: p.dir });
      if (p.search) qs.set("search", p.search);
      for (const [k, v] of JSON.parse(extraKey) as [string, string][]) qs.set(k, v);
      return apiRequest<ListResponse<T>>(`${endpoint}?${qs}`).then(async (res) => (transformRows ? { ...res, rows: await transformRows(res.rows) } : res));
    },
    [endpoint, transformRows, extraKey],
  );

  const query = useQuery({
    queryKey: ["admin", queryKey, "list", params, extraKey],
    queryFn: () => fetchPage(params),
    placeholderData: keepPreviousData, // old rows stay on screen (dimmed) while the next page loads
    staleTime: adminTable.staleTimeMs,
    enabled,
    refetchInterval: refetchSeconds ? refetchSeconds * 1000 : false,
    retry: (count, err) => count < 1 && !(err instanceof Error && "status" in err && [401, 403, 404].includes(Number(err.status))),
  });

  const data = query.data;
  // warm the cache for the next page, so "Next" feels instant
  useEffect(() => {
    if (!enabled || !data || data.page >= data.totalPages) return;
    const nextParams = { ...params, page: params.page + 1 };
    void qc.prefetchQuery({ queryKey: ["admin", queryKey, "list", nextParams, extraKey], queryFn: () => fetchPage(nextParams), staleTime: adminTable.staleTimeMs });
  }, [data, params, enabled, qc, queryKey, fetchPage, extraKey]);

  // a filter changed: back to page 1 (not on the first render)
  const firstExtra = useRef(extraKey);
  useEffect(() => {
    if (firstExtra.current === extraKey) return;
    firstExtra.current = extraKey;
    if (params.page !== 1) update({ page: 1 });
  }, [extraKey, params.page, update]);

  // the requested page no longer exists (e.g. page size changed, rows were removed): jump to the last real page
  useEffect(() => {
    if (data && !query.isPlaceholderData && params.page > data.totalPages) update({ page: data.totalPages });
  }, [data, query.isPlaceholderData, params.page, update]);

  return { params, update, query, data, isInitialLoading: query.isPending, // a timed refresh of the same page happens silently (no dimming); a page / sort / filter change still shows the loading state
    isRefreshing: query.isFetching && !query.isPending && (!refetchSeconds || query.isPlaceholderData) };
}
