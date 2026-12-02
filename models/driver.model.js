const { f_select, f_insert } = require("./MasterModule");
const config = require("../config");

const D = config.driver;
const TABLE = `public.md_driver_details d LEFT JOIN public.md_company_details cb ON cb.company_details_id = d.company_details_id`;

/** Does the licence still run? 'expired' (before today), 'expiring' (within the warning window) or 'valid'. */
const LICENCE_STATUS = `CASE WHEN d.dl_expire < CURRENT_DATE THEN 'expired' WHEN d.dl_expire <= CURRENT_DATE + ${Number(D.licenceWarnDays)} THEN 'expiring' ELSE 'valid' END`;

/** Does the authorised letter still run? null when no validity date is saved. */
const AUTH_STATUS = `CASE WHEN d.auth_letter_valid_upto IS NULL THEN NULL WHEN d.auth_letter_valid_upto < CURRENT_DATE THEN 'expired' WHEN d.auth_letter_valid_upto <= CURRENT_DATE + ${Number(D.licenceWarnDays)} THEN 'expiring' ELSE 'valid' END`;

/** Columns the table can be sorted on (UI key -> SQL). */
const SORTABLE = {
  name: "lower(d.name)", mobile: "d.contact_no1", dlNo: "upper(d.dl_no)", dlExpire: "d.dl_expire", status: "d.status",
  branch: "lower(cb.company_name)", dutyStart: "d.start_time", id: "d.driver_details_id",
};
const SEARCHABLE = ["d.name", "d.contact_no1", "d.contact_no2", "d.email", "d.dl_no", "d.aadhar_no", "d.pan_no", "d.voter_id_no", "cb.company_name"];

/** One page of drivers + the total number of matches (one query: COUNT(*) OVER()). `scope` = utils/scope.js scopeFilter() */
async function listPage(q, scope) {
  const search = q.search(scope.params.length + 1);
  const params = [...scope.params, ...search.params];
  const where = `${scope.sql} AND ${search.sql}`;
  const n = params.length;
  const { rows } = await f_select(
    `d.driver_details_id AS id, d.name, d.gender, d.contact_no1 AS mobile, d.contact_no2 AS mobile2, d.email, d.dl_no AS "dlNo",
     to_char(d.dl_expire, 'YYYY-MM-DD') AS "dlExpire", ${LICENCE_STATUS} AS "licenceStatus", d.start_time AS "startTime", d.end_time AS "endTime",
     (d.status = '1') AS active, d.company_details_id AS "branchId", cb.company_name AS "branchName",
     (COALESCE(d.image, '') <> '') AS "hasImage", left(md5(COALESCE(d.image, '')), 8) AS "imageV", COUNT(*) OVER()::int AS total_rows`,
    TABLE, where, `${q.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, q.pageSize, q.offset]);
  let total = rows[0]?.total_rows;
  if (total === undefined) total = q.page > 1 ? (await f_select("count(*)::int AS n", TABLE, where, "", params)).rows[0].n : 0; // asked for a page past the end
  return { rows: rows.map(({ total_rows, ...r }) => r), total }; // eslint-disable-line no-unused-vars
}

/** Everything the form and the view dialog need. Stored file NAMES are returned under `_files` (never sent to the browser). */
const findFull = async (id, scope, tx) =>
  (await f_select(
    `d.driver_details_id AS id, d.name, d.gender, to_char(d.dob, 'YYYY-MM-DD') AS dob, d.contact_no1 AS mobile, d.contact_no2 AS mobile2, d.email,
     d.permanent_address AS "permanentAddress", d.present_address AS "presentAddress", d.dl_no AS "dlNo", to_char(d.dl_expire, 'YYYY-MM-DD') AS "dlExpire",
     ${LICENCE_STATUS} AS "licenceStatus", d.aadhar_no AS "aadharNo", d.pan_no AS "panNo", d.voter_id_no AS "voterIdNo",
     d.salary, d.over_time AS "overtime", d.night_allowance AS "nightAllowance", d.over_night_allowance AS "overNightAllowance", d.km_allowance::text AS "kmAllowance", d.car_washing_charge::text AS "carWashingCharge",
     d.auth_letter_no AS "authLetterNo", to_char(d.auth_letter_valid_upto, 'YYYY-MM-DD') AS "authLetterValidUpto", ${AUTH_STATUS} AS "authLetterStatus", (COALESCE(d.auth_letter, '') <> '') AS "hasAuthLetter",
     d.start_time AS "startTime", d.end_time AS "endTime", (d.status = '1') AS active, d.company_details_id AS "branchId", cb.company_name AS "branchName",
     (COALESCE(d.image, '') <> '') AS "hasImage", (COALESCE(d.dl, '') <> '') AS "hasDl", (COALESCE(d.aadhar, '') <> '') AS "hasAadhar",
     (COALESCE(d.pan, '') <> '') AS "hasPan", (COALESCE(d.voter_id, '') <> '') AS "hasVoterId",
     json_build_object('image', COALESCE(d.image, ''), 'dl', COALESCE(d.dl, ''), 'aadhar', COALESCE(d.aadhar, ''), 'pan', COALESCE(d.pan, ''), 'voterId', COALESCE(d.voter_id, ''), 'authLetter', COALESCE(d.auth_letter, '')) AS "_files"`,
    TABLE, `d.driver_details_id = $${scope.params.length + 1} AND ${scope.sql}`, "", [...scope.params, id], tx)).rows[0] || null;

/** Is another driver already using this value? (case-insensitive; empty values never clash) */
const COLUMN = { mobile: "contact_no1", dlNo: "dl_no", aadharNo: "aadhar_no", panNo: "pan_no", voterIdNo: "voter_id_no" };
async function valueTaken(field, value, exceptId = 0, tx) {
  if (!value) return false;
  return (await f_select("1", "public.md_driver_details", `upper(btrim(${COLUMN[field]})) = upper(btrim($1)) AND driver_details_id <> $2`, "LIMIT 1", [value, exceptId], tx)).rowCount > 0;
}

const FILE_KINDS = Object.entries(D.upload.kinds); // [[kind, {column,...}]]
const FIELDS = [
  ["company_details_id", (d) => d.branchId], ["name", (d) => d.name], ["gender", (d) => d.gender], ["dob", (d) => d.dob],
  ["contact_no1", (d) => d.mobile], ["contact_no2", (d) => d.mobile2], ["email", (d) => d.email],
  ["permanent_address", (d) => d.permanentAddress], ["present_address", (d) => d.presentAddress],
  ["dl_no", (d) => d.dlNo], ["dl_expire", (d) => d.dlExpire], ["aadhar_no", (d) => d.aadharNo], ["pan_no", (d) => d.panNo], ["voter_id_no", (d) => d.voterIdNo],
  ["salary", (d) => d.salary], ["over_time", (d) => d.overtime], ["night_allowance", (d) => d.nightAllowance], ["over_night_allowance", (d) => d.overNightAllowance],
  ["km_allowance", (d) => Number(d.kmAllowance)], ["car_washing_charge", (d) => d.carWashingCharge], ["auth_letter_no", (d) => d.authLetterNo], ["auth_letter_valid_upto", (d) => d.authLetterValidUpto || null], ["start_time", (d) => d.startTime], ["end_time", (d) => d.endTime], ["status", (d) => (d.active ? "1" : "0")],
];

/** Returns the new id. `files` = { kind: storedName | "" }. */
async function insert(d, files, tx) {
  const cols = [...FIELDS.map(([c]) => c), ...FILE_KINDS.map(([, k]) => k.column)];
  const params = [...FIELDS.map(([, get]) => get(d)), ...FILE_KINDS.map(([kind]) => files[kind] ?? "")];
  const r = await f_insert(null, null, null, "", 0, params, tx,
    `INSERT INTO public.md_driver_details (${cols.join(", ")}) VALUES (${params.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING driver_details_id`);
  return r.rows[0].driver_details_id;
}

/** `files`: undefined = keep, "" = remove, a name = replace (per kind). */
async function update(id, d, files, tx) {
  const sets = FIELDS.map(([c], i) => `${c} = $${i + 1}`);
  const params = FIELDS.map(([, get]) => get(d));
  for (const [kind, k] of FILE_KINDS) if (files[kind] !== undefined) { params.push(files[kind]); sets.push(`${k.column} = $${params.length}`); }
  params.push(id);
  return (await f_insert("public.md_driver_details", sets.join(", "), "", `driver_details_id = $${params.length}`, 1, params, tx)).rowCount > 0;
}

module.exports = { SORTABLE, SEARCHABLE, listPage, findFull, valueTaken, insert, update };
