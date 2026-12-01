/**
 * Reusable server-side pagination / sorting / search for EVERY list endpoint.
 *
 *   const q = parseListQuery(req.query, { sortable: { name: "lower(c.name)", ... }, defaultSort: "name", searchable: ["c.name", ...] });
 *   const search = q.search(firstFreeParamNumber);               // { sql, params }  ->  AND-ed into the WHERE
 *   f_select(cols, table, where, `${q.orderBy} LIMIT $n OFFSET $m`, [...params, q.pageSize, q.offset])
 *   ok(res, listResult(rows, total, q))                           // { rows, page, pageSize, total, totalPages, sort, dir, search }
 *
 * Only keys of `sortable` can be sorted on and only values listed in config.list.pageSizes are accepted, so nothing from the
 * query string ever reaches the SQL text; the search text always travels as a bound parameter.
 */
const config = require("../config");

const { list: L } = config;
const toInt = (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? n : NaN; };
const escapeLike = (s) => s.replace(/[\\%_]/g, "\\$&");

function parseListQuery(query, { sortable, defaultSort, defaultDir = "asc", searchable = [], tieBreaker }) {
  const page = Math.max(toInt(query.page) || 1, 1);
  const requestedSize = toInt(query.pageSize);
  const pageSize = L.pageSizes.includes(requestedSize) ? requestedSize : L.defaultPageSize;

  const sort = Object.hasOwn(sortable, query.sort) ? query.sort : defaultSort;
  const dir = String(query.dir ?? defaultDir).toLowerCase() === "desc" ? "desc" : "asc";
  const orderBy = `ORDER BY ${sortable[sort]} ${dir}${tieBreaker ? `, ${tieBreaker}` : ""}`;

  const text = typeof query.search === "string" ? query.search.trim().slice(0, L.maxSearchLength) : "";
  const terms = text.split(/\s+/).filter(Boolean).slice(0, L.maxSearchTerms);

  /** Every word must appear in at least one of the searchable columns. Placeholders start at $firstParam. */
  const searchClause = (firstParam) => {
    if (!terms.length || !searchable.length) return { sql: "TRUE", params: [] };
    const params = terms.map((t) => `%${escapeLike(t)}%`);
    const sql = terms.map((_, i) => `(${searchable.map((col) => `${col}::text ILIKE $${firstParam + i}`).join(" OR ")})`).join(" AND ");
    return { sql, params };
  };

  return { page, pageSize, offset: (page - 1) * pageSize, sort, dir, orderBy, searchText: text, search: searchClause };
}

/** The response body of a list endpoint. */
function listResult(rows, total, q) {
  return { rows, page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(Math.ceil(total / q.pageSize), 1), sort: q.sort, dir: q.dir, search: q.searchText };
}

module.exports = { parseListQuery, listResult };
