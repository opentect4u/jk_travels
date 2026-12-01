/**
 * Vehicle document history. Adding / removing an entry and refreshing the vehicle's "current" document is ONE transaction; an uploaded file of
 * a failed request is removed again, and a removed entry's file is only deleted after the commit.
 */
const config = require("../config");
const Doc = require("../models/vehicleDocument.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { stores } = require("../middleware/uploadVehicleFiles");

const V = config.vehicle;
const TYPES = V.documents.map((d) => d.key);
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });
const validDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Add a new entry (e.g. a renewal). Body: docType, validUpto + optional file under the field named like docType. */
async function add(req, vehicle) {
  const uploads = Object.fromEntries(Object.keys(V.upload.kinds).filter((k) => req.files?.[k]?.[0]).map((k) => [k, req.files[k][0].filename]));
  const discard = () => Promise.all(Object.entries(uploads).map(([kind, name]) => stores[kind].removeFiles(name)));
  try {
    const docType = typeof req.body.docType === "string" ? req.body.docType : "";
    if (!TYPES.includes(docType)) throw fieldsError({ docType: "Choose a document type." });
    const validUpto = typeof req.body.validUpto === "string" ? req.body.validUpto.trim() : "";
    const f = {};
    if (!validUpto) f.validUpto = "Enter the valid-up-to date.";
    else if (!validDate(validUpto)) f.validUpto = "Enter a valid date.";
    else if (await Doc.dateTaken(vehicle.id, docType, validUpto)) f.validUpto = "This document with the same valid-up-to date is already saved.";
    const stray = Object.keys(uploads).find((k) => k !== docType);
    if (stray) f[stray] = "Unexpected file.";
    const name = uploads[docType] || "";
    if (name && !(await stores[docType].hasValidSignature(name))) f.file = "This file is not a valid PDF/image.";
    if (Object.keys(f).length) throw fieldsError(f);

    const id = await withTransaction(async (tx) => {
      const newId = await Doc.insertEntry(vehicle.id, docType, validUpto, name, req.auth?.user?.id, tx);
      await Doc.syncCurrent(vehicle.id, tx);
      return newId;
    });
    return { id };
  } catch (err) {
    await discard();
    throw err.code === "23505" ? fieldsError({ validUpto: "This document with the same valid-up-to date is already saved." }) : err;
  }
}

/** Remove a wrong entry. The last entry of a type cannot be removed (every vehicle always has a current document of each type). */
async function remove(vehicle, entryId) {
  const entry = await Doc.findEntry(vehicle.id, entryId);
  if (!entry) throw new AppError(404, "NOT_FOUND", "Document not found.");
  await withTransaction(async (tx) => {
    if ((await Doc.countOfType(vehicle.id, entry.docType, tx)) <= 1) throw badRequest("LAST_DOCUMENT", "This is the only entry of its kind. Add the new document first, then remove this one.");
    await Doc.deleteEntry(vehicle.id, entryId, tx);
    await Doc.syncCurrent(vehicle.id, tx);
  });
  await stores[entry.docType].removeFiles(entry.fileName); // committed: now the copy can go
}

module.exports = { add, remove };
