/** Generic SQL for the simple masters (see masters/definitions.js). Every query goes through f_select / f_insert. */
const { f_select, f_insert } = require("./MasterModule");

const BRANCH_JOIN = (def) => (def.branchColumn ? `LEFT JOIN public.md_company_details cb ON cb.company_details_id = t.${def.branchColumn}` : "");
const fromSql = (def) => `${def.table} t ${BRANCH_JOIN(def)} ${def.list?.joins ?? ""}`;

/** Columns every response has: id, each field under its key, active, branchId / branchName. */
function baseColumns(def) {
  const cols = [`t.${def.idColumn} AS id`, ...def.fields.map((f) => (f.type === "color" ? `(SELECT p.${f.palette.code} FROM ${f.palette.table} p WHERE p.${f.palette.id} = t.${f.column}) AS "${f.key}"` : `t.${f.column} AS "${f.key}"`))]; // a colour field is shown as its hex code
  if (def.statusColumn) cols.push(`(t.${def.statusColumn} = '1') AS active`);
  if (def.branchColumn) cols.push(`t.${def.branchColumn} AS "branchId"`, `cb.company_name AS "branchName"`);
  return cols;
}

/** `list.select` / `list.sortable` may be written as functions of the request, for values that depend on the user's branch scope. */
const resolve = (value, req) => (typeof value === "function" ? value(req) : value);

/** Sort keys the table accepts (UI key -> SQL). */
function sortableOf(def, req) {
  const s = { id: `t.${def.idColumn}`, ...resolve(def.list.sortable, req) };
  if (def.statusColumn) s.status = `t.${def.statusColumn}`;
  if (def.branchColumn) s.branch = "lower(cb.company_name)";
  return s;
}
const searchableOf = (def) => [...def.list.searchable, ...(def.branchColumn ? ["cb.company_name"] : [])];

/** One page + the total number of matches (one query: COUNT(*) OVER()). `scope` = { sql, params } from utils/scope.js */
async function listPage(def, q, scope, req) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const cols = [...baseColumns(def), ...(def.list.select ? [resolve(def.list.select, req)] : []), "COUNT(*) OVER()::int AS total_rows"];
  const { rows } = await f_select(cols.join(", "), fromSql(def), where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", fromSql(def), where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

const findById = async (def, id, scope, tx) =>
  (await f_select(baseColumns(def).join(", "), fromSql(def), `t.${def.idColumn} = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Is there another record that clashes with `values` on the given unique rule (case-insensitive, same branch)? */
async function uniqueTaken(def, rule, values, branchId, exceptId, tx) {
  const params = [];
  const conds = rule.fields.map((key) => {
    const f = def.fields.find((x) => x.key === key);
    params.push(values[key]);
    return f.type === "text" ? `lower(btrim(t.${f.column})) = lower(btrim($${params.length}))` : `t.${f.column} = $${params.length}`;
  });
  if (def.branchColumn) { params.push(branchId); conds.push(`t.${def.branchColumn} = $${params.length}`); }
  params.push(exceptId);
  conds.push(`t.${def.idColumn} <> $${params.length}`);
  return (await f_select("1", `${def.table} t`, conds.join(" AND "), "LIMIT 1", params, tx)).rowCount > 0;
}

/** Column/value pairs of a save: every field, the status and the branch. */
function writeSet(def, values, branchId) {
  const cols = def.fields.map((f) => [f.column, f.nullIfEmpty && values[f.key] === "" ? null : values[f.key]]); // nullIfEmpty: a blank optional number is NULL, not ''
  if (def.statusColumn) cols.push([def.statusColumn, values.active ? "1" : "0"]);
  if (def.branchColumn) cols.push([def.branchColumn, branchId]);
  return cols;
}

async function insert(def, values, branchId, tx) {
  const set = writeSet(def, values, branchId);
  const r = await f_insert(null, null, null, "", 0, set.map(([, v]) => v), tx,
    `INSERT INTO ${def.table} (${set.map(([c]) => c).join(", ")}) VALUES (${set.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING ${def.idColumn} AS id`);
  return r.rows[0].id;
}

async function update(def, id, values, branchId, tx) {
  const set = writeSet(def, values, branchId);
  const r = await f_insert(def.table, set.map(([c], i) => `${c} = $${i + 1}`).join(", "), "", `${def.idColumn} = $${set.length + 1}`, 1, [...set.map(([, v]) => v), id], tx);
  return r.rowCount > 0;
}

/** "#abc" / "#AABBCC" -> "#AABBCC" */
const fullHex = (h) => { const x = String(h).trim().toUpperCase(); return /^#[0-9A-F]{3}$/.test(x) ? `#${x[1]}${x[1]}${x[2]}${x[2]}${x[3]}${x[3]}` : x; };

/** The palette id of a colour, adding it to the palette when it is new (any colour can be picked). */
async function colorId(field, hex, tx) {
  const p = field.palette, want = fullHex(hex);
  const rows = (await f_select(`${p.id} AS id, ${p.code} AS code`, p.table, "", "", [], tx)).rows;
  const found = rows.find((r) => fullHex(r.code) === want);
  if (found) return found.id;
  const id = rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  await f_insert(null, null, null, "", 0, [id, want, want], tx, `INSERT INTO ${p.table} (${p.id}, ${p.name}, ${p.code}) VALUES ($1, $2, $3)`);
  return id;
}

/** Dropdown rows of a `select` field: [{ value, label, inactive?, ...extra }]. */
async function lookupRows(field) {
  const l = field.lookup;
  const cols = [`${l.id} AS value`, `${l.label} AS label`, ...(l.statusColumn ? [`(${l.statusColumn} <> '1') AS inactive`] : []), ...(l.extra ? [l.extra] : [])];
  return (await f_select(cols.join(", "), l.table, "", `ORDER BY ${l.order ?? l.label}`)).rows;
}
const lookupExists = async (field, value) => (await f_select("1", field.lookup.table, `${field.lookup.id} = $1`, "", [value])).rowCount > 0;

module.exports = { sortableOf, searchableOf, listPage, findById, uniqueTaken, insert, update, colorId, lookupRows, lookupExists };
