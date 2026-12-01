const View = require("../models/supplierRateView.model");
const Rate = require("../models/supplierRate.model");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const id = (raw, what) => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what}.`);
  return n;
};
const optionalId = (raw) => (raw === undefined || raw === "" ? 0 : id(raw, "id"));
/** A city: 0 is the rate for ALL cities (a real choice); undefined / "" = not chosen yet (null). */
const cityParam = (raw) => {
  if (raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw badRequest("VALIDATION_ERROR", "Invalid city.");
  return n;
};
const supplierScope = (req) => scopeFilter(req, "v.company_details_id");
const agreementScope = (req) => scopeFilter(req, "a.company_details_id");

/** The agreement (inside the user's scope), or 404. */
async function loadAgreement(req, agreementId) {
  const found = await Rate.findFull(agreementId, agreementScope(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Agreement not found.");
  return found;
}

/**
 * GET /supplier-rate-view/lookup?supplierId=&agreementId=&cityId=
 * Fills the page's dropdowns step by step: suppliers always; agreements once a supplier is chosen; cities once an agreement is chosen; vehicle types once a city is.
 */
async function lookup(req, res) {
  const supplierId = optionalId(req.query.supplierId), agreementId = optionalId(req.query.agreementId), cityId = cityParam(req.query.cityId);
  const out = { suppliers: await View.suppliers(supplierScope(req)), agreements: [], cities: [], vehicleTypes: [] };
  if (supplierId) {
    if (!out.suppliers.some((s) => s.id === supplierId)) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
    out.agreements = await View.agreements(supplierId);
  }
  if (agreementId) {
    const a = await loadAgreement(req, agreementId);
    if (supplierId && a.supplierId !== supplierId) throw new AppError(404, "NOT_FOUND", "Agreement not found.");
    out.cities = await View.cities(agreementId);
    if (cityId !== null) out.vehicleTypes = await View.vehicleTypes(agreementId, cityId);
  }
  ok(res, out);
}

/** GET /supplier-rate-view/card?agreementId=&cityId=&vehicleTypeId= */
async function card(req, res) {
  const agreementId = id(req.query.agreementId, "agreement"), cityId = cityParam(req.query.cityId), vehicleTypeId = id(req.query.vehicleTypeId, "vehicle type");
  const agreement = await loadAgreement(req, agreementId);
  const set = await View.card(agreementId, cityId, vehicleTypeId);
  if (!set) throw new AppError(404, "NOT_FOUND", "No rates for this city and vehicle type.");
  const { _file, ...publicAgreement } = agreement; // eslint-disable-line no-unused-vars
  ok(res, { agreement: publicAgreement, supplier: await View.supplierContact(agreement.supplierId), set });
}

/** GET /supplier-rate-view/sets?page&pageSize&sort&dir&search&vehicleTypeId=&period=current|upcoming|expired */
async function sets(req, res) {
  const q = parseListQuery(req.query, { sortable: View.SET_SORTABLE, defaultSort: "from", defaultDir: "desc", searchable: View.SET_SEARCHABLE, tieBreaker: "r.vendor_car_rate_details_id" });
  const vehicleTypeId = optionalId(req.query.vehicleTypeId);
  const period = ["current", "upcoming", "expired"].includes(req.query.period) ? req.query.period : "";
  const supplierId = optionalId(req.query.supplierId); // the Supplier Details list opens the rate details of one supplier
  const { rows, total } = await View.listSets(q, supplierScope(req), { vehicleTypeId: vehicleTypeId || undefined, supplierId: supplierId || undefined, period });
  ok(res, listResult(rows, total, q));
}

/** GET /supplier-rate-view/sets/filters : the choices of the list's filters */
async function setFilters(req, res) {
  ok(res, { vehicleTypes: await View.usedVehicleTypes() });
}

module.exports = { lookup, card, sets, setFilters };
