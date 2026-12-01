const { f_select, f_insert, f_delete } = require("./MasterModule");
const config = require("../config");

const V = config.vehicle;
const WARN = Number(V.expiryWarnDays);

/** All entries (every renewal) of one vehicle, newest validity first. `isCurrent` = the entry with the latest valid_upto of its type. */
const listForVehicle = async (vehicleId, tx) =>
  (await f_select(
    `d.vehicle_document_id AS id, d.doc_type AS "docType", to_char(d.valid_upto, 'YYYY-MM-DD') AS "validUpto", (d.file_name <> '') AS "hasFile",
     to_char(d.created_at, 'YYYY-MM-DD') AS "addedOn", (d.vehicle_document_id = cur.id) AS "isCurrent",
     CASE WHEN d.valid_upto < CURRENT_DATE THEN 'expired' WHEN d.valid_upto <= CURRENT_DATE + ${WARN} THEN 'expiring' ELSE 'valid' END AS status`,
    `public.md_vehicle_document d
     JOIN LATERAL (SELECT c.vehicle_document_id AS id FROM public.md_vehicle_document c WHERE c.vehicle_details_id = d.vehicle_details_id AND c.doc_type = d.doc_type ORDER BY c.valid_upto DESC, c.vehicle_document_id DESC LIMIT 1) cur ON true`,
    "d.vehicle_details_id = $1", "ORDER BY d.doc_type, d.valid_upto DESC, d.vehicle_document_id DESC", [vehicleId], tx)).rows;

/** One entry of that vehicle (the stored file name is returned for the caller only, never sent to the browser). */
const findEntry = async (vehicleId, id, tx) =>
  (await f_select(`vehicle_document_id AS id, doc_type AS "docType", to_char(valid_upto, 'YYYY-MM-DD') AS "validUpto", file_name AS "fileName"`, "public.md_vehicle_document",
    "vehicle_details_id = $1 AND vehicle_document_id = $2", "", [vehicleId, id], tx)).rows[0] || null;

const dateTaken = async (vehicleId, docType, validUpto, tx) =>
  (await f_select("1", "public.md_vehicle_document", "vehicle_details_id = $1 AND doc_type = $2 AND valid_upto = $3", "LIMIT 1", [vehicleId, docType, validUpto], tx)).rowCount > 0;

const countOfType = async (vehicleId, docType, tx) =>
  (await f_select("count(*)::int AS n", "public.md_vehicle_document", "vehicle_details_id = $1 AND doc_type = $2", "", [vehicleId, docType], tx)).rows[0].n;

const insertEntry = async (vehicleId, docType, validUpto, fileName, userId, tx) =>
  (await f_insert(null, null, null, "", 0, [vehicleId, docType, validUpto, fileName || "", userId ?? null], tx,
    `INSERT INTO public.md_vehicle_document (vehicle_details_id, doc_type, valid_upto, file_name, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING vehicle_document_id`)).rows[0].vehicle_document_id;

const deleteEntry = (vehicleId, id, tx) => f_delete("public.md_vehicle_document", "vehicle_details_id = $1 AND vehicle_document_id = $2", [vehicleId, id], tx);

/** Copy the CURRENT entry of each type onto md_vehicle_details (date + copy), which the list, the expiry status and the legacy columns read. */
async function syncCurrent(vehicleId, tx) {
  const current = (col) => `(SELECT ${col} FROM public.md_vehicle_document c WHERE c.vehicle_details_id = $1 AND c.doc_type = '%T' ORDER BY c.valid_upto DESC, c.vehicle_document_id DESC LIMIT 1)`;
  const sets = V.documents.flatMap((d) => [
    `${d.column} = ${current("c.valid_upto").replace("%T", d.key)}`,
    `${V.upload.kinds[d.key].column} = COALESCE(${current("c.file_name").replace("%T", d.key)}, '')`,
  ]);
  await f_insert("public.md_vehicle_details", sets.join(", "), "", "vehicle_details_id = $1", 1, [vehicleId], tx);
}

module.exports = { listForVehicle, findEntry, dateTaken, countOfType, insertEntry, deleteEntry, syncCurrent };
