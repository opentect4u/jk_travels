const Supplier = require("../models/supplier.model");
const Vehicle = require("../models/supplierVehicle.model");
const VehicleService = require("../services/supplierVehicle.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const positiveId = (raw, what) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what} id.`);
  return id;
};
/** The supplier (inside the user's scope) these vehicles belong to, or 404. */
async function loadSupplier(req) {
  const found = await Supplier.findFull(positiveId(req.params.id, "supplier"), scopeFilter(req, "v.company_details_id"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  return found;
}
async function loadVehicle(req, supplier) {
  const found = await Vehicle.findFull(supplier.id, positiveId(req.params.vehicleId, "vehicle"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Vehicle not found.");
  return found;
}
const supplierSummary = (s) => ({ id: s.id, name: s.name, owner: s.owner, active: s.active, branchName: s.branchName, vehicles: s.vehicles });

/** GET /suppliers/:id/vehicles?page&pageSize&sort&dir&search  (the supplier summary rides along in `supplier`) */
async function list(req, res) {
  const supplier = await loadSupplier(req);
  const q = parseListQuery(req.query, { sortable: Vehicle.SORTABLE, defaultSort: "vehicleNo", searchable: Vehicle.SEARCHABLE, tieBreaker: "c.vendor_car_details_id" });
  const { rows, total } = await Vehicle.listPage(supplier.id, q);
  ok(res, { ...listResult(rows, total, q), supplier: supplierSummary(supplier) });
}
/** GET /suppliers/:id/vehicles/form-options */
async function formOptions(req, res) {
  const supplier = await loadSupplier(req);
  const keep = Number(req.query.vehicleId) || 0;
  const current = keep ? await Vehicle.findFull(supplier.id, keep) : null;
  ok(res, { supplier: supplierSummary(supplier), vehicleTypes: await Vehicle.vehicleTypes(current?.vehicleTypeId ?? 0) });
}
/** GET /suppliers/:id/vehicles/:vehicleId */
async function get(req, res) {
  const supplier = await loadSupplier(req);
  ok(res, { supplier: supplierSummary(supplier), vehicle: await loadVehicle(req, supplier) });
}
/** POST /suppliers/:id/vehicles */
async function create(req, res) {
  ok(res, await VehicleService.create(req.body, await loadSupplier(req)), 201);
}
/** PUT /suppliers/:id/vehicles/:vehicleId */
async function update(req, res) {
  const supplier = await loadSupplier(req);
  const existing = await loadVehicle(req, supplier);
  await VehicleService.update(req.body, supplier, existing);
  ok(res, { id: existing.id });
}

module.exports = { list, formOptions, get, create, update };
