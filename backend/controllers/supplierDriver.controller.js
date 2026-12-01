const Supplier = require("../models/supplier.model");
const Driver = require("../models/supplierDriver.model");
const DriverService = require("../services/supplierDriver.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const positiveId = (raw, what) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what} id.`);
  return id;
};
/** The supplier (inside the user's scope) these drivers belong to, or 404. */
async function loadSupplier(req) {
  const found = await Supplier.findFull(positiveId(req.params.id, "supplier"), scopeFilter(req, "v.company_details_id"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  return found;
}
async function loadDriver(req, supplier) {
  const found = await Driver.findFull(supplier.id, positiveId(req.params.driverId, "driver"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Driver not found.");
  return found;
}
const supplierSummary = (s) => ({ id: s.id, name: s.name, owner: s.owner, active: s.active, branchName: s.branchName });

/** GET /suppliers/:id/drivers?page&pageSize&sort&dir&search */
async function list(req, res) {
  const supplier = await loadSupplier(req);
  const q = parseListQuery(req.query, { sortable: Driver.SORTABLE, defaultSort: "name", searchable: Driver.SEARCHABLE, tieBreaker: "d.vendor_driver_details_id" });
  const { rows, total } = await Driver.listPage(supplier.id, q);
  ok(res, { ...listResult(rows, total, q), supplier: supplierSummary(supplier) });
}
/** GET /suppliers/:id/drivers/form-options : the supplier summary for the header of the form */
async function formOptions(req, res) {
  ok(res, { supplier: supplierSummary(await loadSupplier(req)) });
}
/** GET /suppliers/:id/drivers/:driverId */
async function get(req, res) {
  const supplier = await loadSupplier(req);
  ok(res, { supplier: supplierSummary(supplier), driver: await loadDriver(req, supplier) });
}
/** POST /suppliers/:id/drivers */
async function create(req, res) {
  ok(res, await DriverService.create(req.body, await loadSupplier(req)), 201);
}
/** PUT /suppliers/:id/drivers/:driverId */
async function update(req, res) {
  const supplier = await loadSupplier(req);
  const existing = await loadDriver(req, supplier);
  await DriverService.update(req.body, supplier, existing);
  ok(res, { id: existing.id });
}

module.exports = { list, formOptions, get, create, update };
