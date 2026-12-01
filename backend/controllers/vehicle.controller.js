const config = require("../config");
const Vehicle = require("../models/vehicle.model");
const Branch = require("../models/branch.model");
const VehicleService = require("../services/vehicle.service");
const Doc = require("../models/vehicleDocument.model");
const DocService = require("../services/vehicleDocument.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadVehicleFiles");

const V = config.vehicle;
/** A vehicle belongs to one real branch: branch mode sees that branch's vehicles, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "v.company_details_id");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid vehicle id.");
  return id;
};

/** The vehicle the user asked for, or 404 (also when it is outside their current scope). */
async function loadVisible(req) {
  const found = await Vehicle.findFull(positiveId(req.params.id), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");
  return found;
}
/** Never send stored file names to the browser. */
const publicView = ({ _files, ...rest }) => rest; // eslint-disable-line no-unused-vars

/** GET /vehicles?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Vehicle.SORTABLE, defaultSort: "carNo", searchable: Vehicle.SEARCHABLE, tieBreaker: "v.vehicle_details_id" });
  const { rows, total } = await Vehicle.listPage(q, scopeOf(req));
  ok(res, listResult(rows, total, q));
}

/** GET /vehicles/form-options - types and drivers carry their branch so the form can narrow them to the chosen branch. */
async function formOptions(req, res) {
  const inBranch = req.auth.scope.mode === config.scope.BRANCH;
  const branchId = inBranch ? req.auth.scope.branchId : null;
  const [vehicleTypes, drivers, fuelTypes, branches] = await Promise.all([
    Vehicle.vehicleTypes(branchId), Vehicle.drivers(branchId), Vehicle.fuelTypes(),
    inBranch ? Branch.findById(branchId).then((b) => (b ? [b] : [])) : Branch.listAll(),
  ]);
  ok(res, {
    branches, branchLocked: inBranch, activeBranchId: branchId, vehicleTypes, drivers, fuelTypes,
    globalBranchId: config.scope.globalBranchId,
    documents: V.documents.map(({ key, field, label }) => ({ key, field, label })),
    expiryWarnDays: V.expiryWarnDays,
    files: Object.fromEntries(Object.entries(V.upload.kinds).map(([kind, k]) => [kind, { label: k.label, maxBytes: k.maxBytes, extensions: V.upload.groups[k.group] }])),
  });
}

/** GET /vehicles/:id */
async function get(req, res) {
  ok(res, publicView(await loadVisible(req)));
}

/** POST /vehicles (multipart) */
async function create(req, res) {
  ok(res, await VehicleService.create(req), 201);
}

/** PUT /vehicles/:id (multipart) */
async function update(req, res) {
  const existing = await loadVisible(req);
  await VehicleService.update(req, existing);
  ok(res, { id: existing.id });
}

/** GET /vehicles/:id/files/:kind */
async function file(req, res) {
  const kind = req.params.kind;
  if (!Object.hasOwn(V.upload.kinds, kind)) throw badRequest("VALIDATION_ERROR", "Unknown file.");
  const existing = await loadVisible(req);
  const name = existing._files[kind];
  if (!name) throw new AppError(404, "NOT_FOUND", "No file saved.");
  const store = stores[kind];
  res.type(store.contentTypeOf(name)).set({
    "Content-Disposition": `inline; filename="${kind}-${existing.carNo}${name.slice(name.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300", // a re-upload gets a new file name, and the list adds ?v=<hash>
  });
  res.sendFile(store.fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

/** GET /vehicles/:id/documents - every entry (current + older) of every document type. */
async function documents(req, res) {
  const v = await loadVisible(req);
  ok(res, { documents: await Doc.listForVehicle(v.id) });
}

/** POST /vehicles/:id/documents (multipart: docType, validUpto, file named like docType) */
async function addDocument(req, res) {
  const v = await loadVisible(req);
  ok(res, await DocService.add(req, v), 201);
}

/** DELETE /vehicles/:id/documents/:docId */
async function removeDocument(req, res) {
  const v = await loadVisible(req);
  const docId = positiveId(req.params.docId);
  await DocService.remove(v, docId);
  ok(res, { id: docId });
}

/** GET /vehicles/:id/documents/:docId/file - the scanned copy of one entry (current or old). */
async function documentFile(req, res) {
  const v = await loadVisible(req);
  const entry = await Doc.findEntry(v.id, positiveId(req.params.docId));
  if (!entry?.fileName) throw new AppError(404, "NOT_FOUND", "No file saved.");
  const store = stores[entry.docType];
  res.type(store.contentTypeOf(entry.fileName)).set({
    "Content-Disposition": `inline; filename="${entry.docType}-${v.carNo}-${entry.validUpto}${entry.fileName.slice(entry.fileName.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(entry.fileName), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

module.exports = { list, formOptions, get, create, update, file, documents, addDocument, removeDocument, documentFile };
