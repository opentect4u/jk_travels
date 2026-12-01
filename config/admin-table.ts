/** Settings shared by every admin data table (components/admin/table). Keep the page sizes in step with backend config.list.pageSizes. */
export const adminTable = {
  pageSizes: [10, 25, 50, 100],
  defaultPageSize: 10,
  searchDebounceMs: 350,
  /** Fresh enough to show instantly when going back to a page already visited. */
  staleTimeMs: 30_000,
} as const;
