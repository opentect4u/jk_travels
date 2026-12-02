/**
 * Supporting documents of a supplier contract. One file per request; the file is checked (type, size, real PDF/image content) before the row is
 * saved, an uploaded file of a failed request is removed again, and a removed document's file only after the row is gone.
 */
const config = require("../config");
const Doc = require("../models/supplierRateDocument.model");
const { AppError, badRequest } = require("../utils/errors");
const { stores } = require("../middleware/uploadSupplierRateDocuments");

const store = stores.document;
const MAX = config.supplierRate.maxDocumentsPerContract;
const fieldsError = (message) => badRequest("VALIDATION_ERROR", message, { fields: { document: message } });

/** The client's file name, trimmed and cleaned for display only (the file on disk has a random name). */
const displayName = (raw) => {
  const base = String(raw ?? "").replace(/[\\/]+/g, "/").split("/").pop().replace(/[\u0000-\u001f]/g, "").trim();
  return (base || "document").slice(0, 200);
};

async function add(req, agreement) {
  const file = req.files?.document?.[0];
  try {
    if (!file) throw fieldsError("Choose a PDF or image file to upload.");
    if (!(await store.hasValidSignature(file.filename))) throw fieldsError("This file is not a valid PDF/image.");
    if ((await Doc.count(agreement.id)) >= MAX) throw fieldsError(`A contract can hold up to ${MAX} documents. Remove one first.`);
    return { id: await Doc.insert(agreement.id, file.filename, displayName(file.originalname), req.auth?.user?.id) };
  } catch (err) {
    await store.removeFiles(file?.filename);
    throw err;
  }
}

async function remove(agreement, docId) {
  const doc = await Doc.find(agreement.id, docId);
  if (!doc) throw new AppError(404, "NOT_FOUND", "Document not found.");
  await Doc.remove(agreement.id, docId);
  await store.removeFiles(doc.fileName);
}

module.exports = { add, remove };
