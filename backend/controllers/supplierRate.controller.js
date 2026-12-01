const config = require("../config");
const Rate = require("../models/supplierRate.model");
const RateService = require("../services/supplierRate.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadSupplierRateFiles");

const R = config.supplierRate;
/** An agreement belongs to a branch (its supplier's): branch mode sees that branch's agreements, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "a.company_details_id");
const supplierScopeOf = (req) => scopeFilter(req, "v.company_details_id");

const positiveId = (raw, what) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what} id.`);
  return id;
};

/** The agreement the user asked for, or 404 (also when it is outside their current scope). */
async function loadAgreement(req) {
  const found = await Rate.findFull(positiveId(req.params.id, "agreement"), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Agreement not found.");
  return found;
}
async function loadSet(req, agreement) {
  const found = await Rate.findSet(agreement.id, positiveId(req.params.setId, "rate set"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Rate set not found.");
  return found;
}
/** Never send stored file names to the browser. */
const publicView = ({ _file, ...rest }) => rest; // eslint-disable-line no-unused-vars

/** GET /supplier-rates?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Rate.SORTABLE, defaultSort: "period", searchable: Rate.SEARCHABLE, tieBreaker: "a.vendor_car_rate_agreement_id" });
  const { rows, total } = await Rate.listPage(q, scopeOf(req));
  ok(res, listResult(rows, total, q));
}

/** GET /supplier-rates/form-options : the suppliers an agreement can be added to (+ ?supplierId= the end of that supplier's last agreement) */
async function formOptions(req, res) {
  const supplierId = Number(req.query.supplierId) || 0;
  let lastEnd = null;
  if (supplierId && (await Rate.findSupplier(supplierId, supplierScopeOf(req)))) lastEnd = await Rate.lastEnd(supplierId, Number(req.query.exceptId) || 0);
  ok(res, {
    suppliers: await Rate.supplierOptions(supplierScopeOf(req)), showBranch: req.auth.scope.mode === config.scope.GLOBAL, lastEnd,
    file: { label: R.upload.kinds.agreementCopy.label, maxBytes: R.upload.kinds.agreementCopy.maxBytes, extensions: R.upload.groups.document },
  });
}

const get = async (req, res) => ok(res, publicView(await loadAgreement(req)));
const create = async (req, res) => ok(res, await RateService.createAgreement(req), 201);

/** PUT /supplier-rates/:id (multipart) */
async function update(req, res) {
  const existing = await loadAgreement(req);
  await RateService.updateAgreement(req, existing);
  ok(res, { id: existing.id });
}

/** GET /supplier-rates/:id/file : the signed copy, only for users who may see the agreement */
async function file(req, res) {
  const existing = await loadAgreement(req);
  if (!existing._file) throw new AppError(404, "NOT_FOUND", "No file saved.");
  const store = stores.agreementCopy;
  res.type(store.contentTypeOf(existing._file)).set({
    "Content-Disposition": `inline; filename="agreement-${existing.id}${existing._file.slice(existing._file.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(existing._file), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

// ---- rate sets of an agreement -------------------------------------------------------------------------------------------
/** GET /supplier-rates/:id/rates */
async function listSets(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { agreement: publicView(agreement), sets: await Rate.listSets(agreement.id) });
}
/** GET /supplier-rates/:id/rates/form-options */
async function setOptions(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { agreement: publicView(agreement), ...(await Rate.setOptions()), maxAmount: R.maxAmount });
}
/** GET /supplier-rates/:id/rates/:setId */
async function getSet(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { agreement: publicView(agreement), set: await loadSet(req, agreement) });
}
/** POST /supplier-rates/:id/rates */
async function createSet(req, res) {
  ok(res, await RateService.createSet(req.body, await loadAgreement(req)), 201);
}
/** PUT /supplier-rates/:id/rates/:setId */
async function updateSet(req, res) {
  const agreement = await loadAgreement(req);
  const existing = await loadSet(req, agreement);
  await RateService.updateSet(req.body, agreement, existing);
  ok(res, { id: existing.id });
}

// ---- the rate card screen ---------------------------------------------------------------------------------------------------
/** GET /supplier-rates/supplier/:supplierId : the supplier, its contract dates (newest first) and the start date a new contract should get */
async function contracts(req, res) {
  const supplierId = positiveId(req.params.supplierId, "supplier");
  const supplier = await Rate.supplierCard(supplierId, supplierScopeOf(req));
  if (!supplier) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  ok(res, { supplier, contracts: await Rate.contractsOf(supplierId), lastEnd: await Rate.lastEnd(supplierId) });
}

/** GET /supplier-rates/:id/card?cityId=&vehicleTypeId= : saved rates of that vehicle group + city (0 = all) or null, with every duty type */
async function getCard(req, res) {
  const agreement = await loadAgreement(req);
  const cityId = Number.parseInt(req.query.cityId, 10), vehicleTypeId = Number.parseInt(req.query.vehicleTypeId, 10);
  if (!Number.isInteger(cityId) || cityId < 0 || !Number.isInteger(vehicleTypeId) || vehicleTypeId <= 0) throw badRequest("VALIDATION_ERROR", "Choose the vehicle group and city.");
  ok(res, { set: await Rate.findCard(agreement.id, cityId, vehicleTypeId), dutyTypes: await Rate.dutyTypeList() });
}

/** PUT /supplier-rates/:id/card */
async function saveCard(req, res) {
  const agreement = await loadAgreement(req);
  const supplier = await Rate.supplierCard(agreement.supplierId, supplierScopeOf(req));
  if (!supplier) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  ok(res, await RateService.saveCard(req.body, agreement, supplier));
}

module.exports = { contracts, getCard, saveCard, list, formOptions, get, create, update, file, listSets, setOptions, getSet, createSet, updateSet };
