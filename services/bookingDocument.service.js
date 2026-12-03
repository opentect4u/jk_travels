/**
 * Documents of a booking. One file per request; the file is checked (type, size, real PDF/image content) before the row is saved and an uploaded
 * file of a failed request is removed again. Only the person who created the booking may attach, and only for a short time afterwards.
 */
const config = require("../config");
const Doc = require("../models/bookingDocument.model");
const { withTransaction } = require("../models/MasterModule");
const { badRequest } = require("../utils/errors");
const { stores } = require("../middleware/uploadBookingDocuments");

const store = stores.document;
const MAX = config.booking.maxDocumentsPerBooking;
const fieldsError = (message) => badRequest("VALIDATION_ERROR", message, { fields: { document: message } });

/** The client's file name, trimmed and cleaned for display only (the file on disk has a random name). */
const displayName = (raw) => {
  const base = String(raw ?? "").replace(/[\\/]+/g, "/").split("/").pop().replace(/[\u0000-\u001f]/g, "").trim();
  return (base || "document").slice(0, 200);
};

/** `bookings` = the booking(s) the uploaded file belongs to (one file on disk, one row per booking). */
async function add(req, bookings) {
  const file = req.files?.document?.[0];
  try {
    if (!file) throw fieldsError("Choose a PDF or image file to upload.");
    if (bookings.some((b) => !b.createdRecently)) throw fieldsError("Documents can only be attached right after the booking was created, by the person who created it.");
    if (!(await store.hasValidSignature(file.filename))) throw fieldsError("This file is not a valid PDF/image.");
    for (const b of bookings) if ((await Doc.count(b.id)) >= MAX) throw fieldsError(`A booking can hold up to ${MAX} documents.`);
    const name = displayName(file.originalname);
    const ids = await withTransaction(async (tx) => { const out = []; for (const b of bookings) out.push(await Doc.insert(b.id, file.filename, name, req.auth?.user?.id, tx)); return out; });
    return { id: ids[0], ids };
  } catch (err) {
    await store.removeFiles(file?.filename);
    throw err;
  }
}

module.exports = { add };
