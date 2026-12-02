const { f_select, f_insert, f_delete } = require("./MasterModule");

/** Documents of one contract, oldest first. The stored file name stays on the server. */
const listFor = async (agreementId, tx) =>
  (await f_select(`division_car_rate_document_id AS id, original_name AS name, to_char(created_at, 'YYYY-MM-DD') AS "addedOn", lower(right(file_name, 4)) = '.pdf' AS "isPdf"`,
    "public.md_division_car_rate_document", "division_car_rate_agreement_id = $1", "ORDER BY division_car_rate_document_id", [agreementId], tx)).rows;

const find = async (agreementId, id, tx) =>
  (await f_select(`division_car_rate_document_id AS id, original_name AS name, file_name AS "fileName"`, "public.md_division_car_rate_document",
    "division_car_rate_agreement_id = $1 AND division_car_rate_document_id = $2", "", [agreementId, id], tx)).rows[0] || null;

const count = async (agreementId, tx) =>
  (await f_select("count(*)::int AS n", "public.md_division_car_rate_document", "division_car_rate_agreement_id = $1", "", [agreementId], tx)).rows[0].n;

const insert = async (agreementId, fileName, originalName, userId, tx) =>
  (await f_insert(null, null, null, "", 0, [agreementId, fileName, originalName, userId ?? null], tx,
    `INSERT INTO public.md_division_car_rate_document (division_car_rate_agreement_id, file_name, original_name, created_by) VALUES ($1, $2, $3, $4) RETURNING division_car_rate_document_id`)).rows[0].division_car_rate_document_id;

const remove = (agreementId, id, tx) => f_delete("public.md_division_car_rate_document", "division_car_rate_agreement_id = $1 AND division_car_rate_document_id = $2", [agreementId, id], tx);

module.exports = { listFor, find, count, insert, remove };
