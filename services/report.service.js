/**
 * Report > ... : one engine for every report of services/reports/definitions.js.
 *   GET /reports                    the reports this user may open (grouped)
 *   GET /reports/:key/meta          title, filters (with their option lists, defaults), columns
 *   GET /reports/:key?filters&page&pageSize&sort&dir&search   one page of the result + the totals of the whole result
 *   GET /reports/:key/export?format=xlsx|pdf&filters...        the whole result as a file
 * A report's SQL is wrapped: SELECT ... FROM (<report sql>) t WHERE <search> ORDER BY <whitelisted column> LIMIT .. OFFSET ..
 * Sort keys and searchable columns come from the report's own column list, every filter value is a bound parameter.
 */
const config = require("../config");
const { pool } = require("../config/db");
const { REPORTS, GROUPS } = require("./reports/definitions");
const { can } = require("../middleware/requirePermission");
const { scopeFilter } = require("../utils/scope");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { AppError } = require("../utils/errors");
const { str, posInt, fieldsError, isRealDate, today } = require("./booking.service");

/** isRealDate throws on impossible dates such as month 13: those are simply invalid here. */
const validDate = (v) => { try { return isRealDate(v); } catch { return false; } };
const BY_KEY = new Map(REPORTS.map((r) => [r.key, r]));
const MAX_EXPORT_ROWS = config.reports?.maxExportRows ?? 20000;
const STATEMENT_TIMEOUT_MS = 45_000;

/** The report the user asked for, if they may open it (else 404 / 403). */
function reportOf(req, key, op = "view") {
  const r = BY_KEY.get(key);
  if (!r) throw new AppError(404, "NOT_FOUND", "Unknown report.");
  if (!can(req.auth, GROUPS[r.group].perm, op)) throw new AppError(403, "FORBIDDEN", op === "export" ? "You may not download this report." : "You do not have permission to open this report.");
  return r;
}

/** Bound parameters of one query. */
class Params {
  constructor(req) { this.req = req; this.list = []; }
  p(v) { this.list.push(v); return `$${this.list.length}`; }
  scope(column) { const s = scopeFilter(this.req, column, { firstParam: this.list.length + 1 }); this.list.push(...s.params); return s.sql; }
}

const fyStart = (d) => { const [y, m] = d.split("-").map(Number); return `${m >= 4 ? y : y - 1}-04-01`; };
const monthStart = (d) => `${d.slice(0, 8)}01`;
/** The starting date frame of a report. */
const defaultRange = (kind) => { const t = today(); return kind === "fy" ? { from: fyStart(t), to: t } : kind === "month" ? { from: monthStart(t), to: t } : { from: "", to: "" }; };

/** The filter values of the request, checked against the report's filter list. Missing keys take the defaults. */
function readFilters(r, qy) {
  const f = {}, e = {};
  for (const fl of r.filters) {
    if (fl.type === "dateRange") {
      const d = defaultRange(fl.default);
      for (const k of ["from", "to"]) {
        const v = qy[k] === undefined ? d[k] : str(qy[k]) === "-" ? "" : str(qy[k]); // "-" = no limit
        if (v && !validDate(v)) e[k] = "Enter a valid date."; else f[k] = v;
      }
      if (f.from && f.to && f.to < f.from) e.to = "The to date is before the from date.";
    } else if (fl.type === "id") {
      const v = str(qy[fl.key]);
      if (v) { const n = posInt(v); if (n) f[fl.key] = n; else e[fl.key] = "Choose a valid value."; }
    } else if (fl.type === "enum") {
      const v = qy[fl.key] === undefined ? (fl.default ?? "") : str(qy[fl.key]);
      if (v && !fl.options.some((o) => o.value === v)) e[fl.key] = "Choose a valid value."; else f[fl.key] = v;
    }
  }
  if (Object.keys(e).length) throw fieldsError(e);
  return f;
}

/** The report's query with paging / search / sort around it. `all` = no paging (the download). */
async function run(req, r, qy, { all = false } = {}) {
  const f = readFilters(r, qy);
  const params = new Params(req);
  const inner = r.sql({ req, f, q: params });
  const sortable = Object.fromEntries(r.columns.map((c) => [c.key, `t."${c.key}"`]));
  const searchable = r.columns.filter((c) => c.type === "text" || c.type === "date").map((c) => `t."${c.key}"`);
  const q = parseListQuery(qy, { sortable, defaultSort: r.defaultSort, defaultDir: r.defaultDir ?? "asc", searchable });
  const s = q.search(params.list.length + 1);
  const base = [...params.list, ...s.params];
  const totals = r.columns.filter((c) => c.total);
  const client = await pool.connect();
  try {
    await client.query(`SET statement_timeout = ${STATEMENT_TIMEOUT_MS}`);
    const sum = (await client.query(`SELECT COUNT(*)::int AS n${totals.map((c) => `, COALESCE(SUM(t."${c.key}"), 0)::float AS "${c.key}"`).join("")} FROM (${inner}) t WHERE ${s.sql}`, base)).rows[0];
    if (all && sum.n > MAX_EXPORT_ROWS) throw new AppError(413, "TOO_MANY_ROWS", `${sum.n} rows match; a download holds at most ${MAX_EXPORT_ROWS}. Narrow the dates or the filters.`);
    const limit = all ? "" : `LIMIT ${q.pageSize} OFFSET ${q.offset}`;
    const rows = (await client.query(`SELECT * FROM (${inner}) t WHERE ${s.sql} ${q.orderBy} NULLS LAST ${limit}`, base)).rows;
    const { n, ...sums } = sum;
    return { f, q, rows, total: n, sums };
  } catch (err) {
    if (err?.code === "57014") throw new AppError(504, "REPORT_TOO_SLOW", "The report took too long. Narrow the dates or the filters.");
    throw err;
  } finally {
    await client.query("RESET statement_timeout").catch(() => {});
    client.release();
  }
}

// ---- endpoints ------------------------------------------------------------------------------------------------------------------------------

/** GET /reports : the groups and reports the user may open. */
function catalog(req) {
  return Object.entries(GROUPS)
    .filter(([, g]) => can(req.auth, g.perm, "view"))
    .map(([key, g]) => ({ key, label: g.label, canExport: can(req.auth, g.perm, "export"), reports: REPORTS.filter((r) => r.group === key).map(({ key: k, title, description }) => ({ key: k, title, description })) }));
}

/** The option lists the filters name (`source`), in the user's scope. */
async function sourceOptions(req, sources) {
  const out = {};
  const run1 = async (sql, params) => (await pool.query(sql, params)).rows.map((x) => ({ value: String(x.id), label: x.label }));
  for (const src of sources) {
    if (src === "customers") { const s = scopeFilter(req, "company_details_id"); out[src] = await run1(`SELECT company_customer_details_id AS id, btrim(company_name) AS label FROM public.md_company_customer_details WHERE ${s.sql} AND company_details_id > 0 ORDER BY lower(btrim(company_name))`, s.params); }
    if (src === "suppliers") { const s = scopeFilter(req, "company_details_id"); out[src] = await run1(`SELECT vendor_details_id AS id, btrim(vendor_name) AS label FROM public.md_vendor_details WHERE ${s.sql} AND company_details_id > 0 ORDER BY lower(btrim(vendor_name))`, s.params); }
    if (src === "cities") out[src] = await run1("SELECT city_id AS id, btrim(city) AS label FROM public.md_city WHERE status = '1' ORDER BY lower(btrim(city))", []);
    if (src === "vehicleTypes") { const s = scopeFilter(req, "company_details_id", { includeGlobal: true }); out[src] = await run1(`SELECT vehicle_type_id AS id, btrim(vehicle_type) AS label FROM public.md_vehicle_type WHERE ${s.sql} AND status = '1' ORDER BY lower(btrim(vehicle_type))`, s.params); }
  }
  return out;
}

/** GET /reports/:key/meta */
async function meta(req, key) {
  const r = reportOf(req, key);
  const sources = [...new Set(r.filters.filter((f) => f.type === "id").map((f) => f.source))];
  const options = await sourceOptions(req, sources);
  const filters = r.filters.map((fl) => {
    if (fl.type === "dateRange") return { ...fl, defaultValue: defaultRange(fl.default) };
    if (fl.type === "id") return { ...fl, options: options[fl.source] ?? [] };
    return { ...fl, defaultValue: fl.default ?? "" };
  });
  return { key: r.key, group: r.group, groupLabel: GROUPS[r.group].label, title: r.title, description: r.description, filters, columns: r.columns, defaultSort: r.defaultSort, defaultDir: r.defaultDir ?? "asc", canExport: can(req.auth, GROUPS[r.group].perm, "export"), maxExportRows: MAX_EXPORT_ROWS, today: today() };
}

/** GET /reports/:key */
async function page(req, key) {
  const r = reportOf(req, key);
  const { q, rows, total, sums } = await run(req, r, req.query ?? {});
  return { ...listResult(rows, total, q), sums };
}

/** GET /reports/:key/export */
async function exportReport(req, key) {
  const r = reportOf(req, key, "export");
  const format = req.query.format === "pdf" ? "pdf" : req.query.format === "xlsx" ? "xlsx" : null;
  if (!format) throw new AppError(400, "VALIDATION_ERROR", "Choose Excel or PDF.");
  const { f, rows, sums } = await run(req, r, req.query ?? {}, { all: true });
  const { buildFile } = require("./reportExport.service");
  return buildFile(r, f, rows, sums, format);
}

module.exports = { catalog, meta, page, exportReport, REPORTS, GROUPS };
