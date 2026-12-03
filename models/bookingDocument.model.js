const { f_select, f_insert } = require("./MasterModule");

/** Documents of one booking, oldest first. The stored file name stays on the server. */
const listFor = async (bookingId, tx) =>
  (await f_select(`booking_attachment_id AS id, original_name AS name, to_char(created_at, 'YYYY-MM-DD') AS "addedOn", lower(right(file_name, 4)) = '.pdf' AS "isPdf"`,
    "public.td_booking_attachment", "booking_details_id = $1", "ORDER BY booking_attachment_id", [bookingId], tx)).rows;

const find = async (bookingId, id, tx) =>
  (await f_select(`booking_attachment_id AS id, original_name AS name, file_name AS "fileName"`, "public.td_booking_attachment",
    "booking_details_id = $1 AND booking_attachment_id = $2", "", [bookingId, id], tx)).rows[0] || null;

const count = async (bookingId, tx) =>
  (await f_select("count(*)::int AS n", "public.td_booking_attachment", "booking_details_id = $1", "", [bookingId], tx)).rows[0].n;

const insert = async (bookingId, fileName, originalName, userId, tx) =>
  (await f_insert(null, null, null, "", 0, [bookingId, fileName, originalName, userId ?? null], tx,
    `INSERT INTO public.td_booking_attachment (booking_details_id, file_name, original_name, created_by) VALUES ($1, $2, $3, $4) RETURNING booking_attachment_id`)).rows[0].booking_attachment_id;

module.exports = { listFor, find, count, insert };
