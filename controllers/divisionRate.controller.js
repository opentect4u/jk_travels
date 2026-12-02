const config = require("../config");
const Rate = require("../models/divisionRate.model");
const RateService = require("../services/divisionRate.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadDivisionRateFiles");
const Doc = require("../models/divisionRateDocument.model");
const Copy = require("../models/divisionRateCopy.model");
const { withTransaction } = require("../models/MasterModule");
const RateView = require("../models/divisionRateView.model");
const DocService = require("../services/divisionRateDocument.service");
const docStores = require("../middleware/uploadDivisionRateDocuments").stores;

const R = config.divisionRate;
/** An agreement belongs to a branch (its division's): branch mode sees that branch's agreements, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "a.company_details_id");
const divisionScopeOf = (req) => scopeFilter(req, "d.company_details_id");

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

/** GET /division-rates?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Rate.SORTABLE, defaultSort: "period", searchable: Rate.SEARCHABLE, tieBreaker: "a.division_car_rate_agreement_id" });
  const { rows, total } = await Rate.listPage(q, scopeOf(req), Number.parseInt(req.query.divisionId, 10) || null);
  ok(res, listResult(rows, total, q));
}

/** GET /division-rates/form-options : the divisions an agreement can be added to (+ ?divisionId= the day after that division's last agreement ends) */
async function formOptions(req, res) {
  const divisionId = Number(req.query.divisionId) || 0;
  let lastEnd = null;
  if (divisionId && (await Rate.findDivision(divisionId, divisionScopeOf(req)))) lastEnd = await Rate.lastEnd(divisionId, Number(req.query.exceptId) || 0);
  ok(res, {
    divisions: await Rate.divisionOptions(divisionScopeOf(req)), showBranch: req.auth.scope.mode === config.scope.GLOBAL, lastEnd,
    file: { label: R.upload.kinds.agreementCopy.label, maxBytes: R.upload.kinds.agreementCopy.maxBytes, extensions: R.upload.groups.document },
  });
}

const get = async (req, res) => ok(res, publicView(await loadAgreement(req)));
const create = async (req, res) => ok(res, await RateService.createAgreement(req), 201);

/** PUT /division-rates/:id (multipart) */
async function update(req, res) {
  const existing = await loadAgreement(req);
  await RateService.updateAgreement(req, existing);
  ok(res, { id: existing.id });
}

/** GET /division-rates/:id/file : the signed copy, only for users who may see the agreement */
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
/** GET /division-rates/:id/rates */
async function listSets(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { agreement: publicView(agreement), sets: await Rate.listSets(agreement.id) });
}
/** GET /division-rates/:id/rates/form-options */
async function setOptions(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { agreement: publicView(agreement), ...(await Rate.setOptions()), maxAmount: R.maxAmount });
}
/** GET /division-rates/:id/rates/:setId */
async function getSet(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { agreement: publicView(agreement), set: await loadSet(req, agreement) });
}
/** POST /division-rates/:id/rates */
async function createSet(req, res) {
  ok(res, await RateService.createSet(req.body, await loadAgreement(req)), 201);
}
/** PUT /division-rates/:id/rates/:setId */
async function updateSet(req, res) {
  const agreement = await loadAgreement(req);
  const existing = await loadSet(req, agreement);
  await RateService.updateSet(req.body, agreement, existing);
  ok(res, { id: existing.id });
}

// ---- the rate card screen ---------------------------------------------------------------------------------------------------
/** GET /division-rates/division/:divisionId : the division, its contract dates (newest first) and the start date a new contract should get */
async function contracts(req, res) {
  const divisionId = positiveId(req.params.divisionId, "division");
  const division = await Rate.divisionCard(divisionId, divisionScopeOf(req));
  if (!division) throw new AppError(404, "NOT_FOUND", "Division not found.");
  ok(res, { division, contracts: await Rate.contractsOf(divisionId), lastEnd: await Rate.lastEnd(divisionId) });
}

/** GET /division-rates/:id/card?cityId=&vehicleTypeId= : saved rates of that vehicle group + city (0 = all) or null, with every duty type */
async function getCard(req, res) {
  const agreement = await loadAgreement(req);
  const cityId = Number.parseInt(req.query.cityId, 10), vehicleTypeId = Number.parseInt(req.query.vehicleTypeId, 10);
  if (!Number.isInteger(cityId) || cityId < 0 || !Number.isInteger(vehicleTypeId) || vehicleTypeId <= 0) throw badRequest("VALIDATION_ERROR", "Choose the vehicle group and city.");
  ok(res, { set: await Rate.findCard(agreement.id, cityId, vehicleTypeId), dutyTypes: await Rate.dutyTypeList() });
}

/** PUT /division-rates/:id/card */
async function saveCard(req, res) {
  const agreement = await loadAgreement(req);
  const division = await Rate.divisionCard(agreement.divisionId, divisionScopeOf(req));
  if (!division) throw new AppError(404, "NOT_FOUND", "Division not found.");
  ok(res, await RateService.saveCard(req.body, agreement, division));
}

// ---- contract documents + the printable rate chart ----------------------------------------------------------------------------
/** GET /division-rates/:id/documents */
async function documents(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { documents: await Doc.listFor(agreement.id), max: R.maxDocumentsPerContract, extensions: R.documentUpload.groups.document, maxBytes: R.documentUpload.kinds.document.maxBytes });
}
/** POST /division-rates/:id/documents (multipart, field "document") */
async function addDocument(req, res) {
  ok(res, await DocService.add(req, await loadAgreement(req)), 201);
}
/** PUT /division-rates/:id/documents/:docId/remove */
async function removeDocument(req, res) {
  const agreement = await loadAgreement(req);
  const docId = positiveId(req.params.docId, "document");
  await DocService.remove(agreement, docId);
  ok(res, { id: docId });
}
/** GET /division-rates/:id/documents/:docId/file */
async function documentFile(req, res) {
  const agreement = await loadAgreement(req);
  const doc = await Doc.find(agreement.id, positiveId(req.params.docId, "document"));
  if (!doc) throw new AppError(404, "NOT_FOUND", "Document not found.");
  const store = docStores.document;
  res.type(store.contentTypeOf(doc.fileName)).set({
    "Content-Disposition": `inline; filename="contract-${agreement.id}-document-${doc.id}${doc.fileName.slice(doc.fileName.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(doc.fileName), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}
/** GET /division-rates/:id/print : everything saved under one contract (dates, every rate set with its duty chart, document names) */
async function printData(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, {
    division: { name: agreement.divisionName, customerName: agreement.customerName, branchName: agreement.branchName },
    contract: { id: agreement.id, fromDate: agreement.fromDate, toDate: agreement.toDate, period: agreement.period },
    sets: await RateView.sets(agreement.id),
    documents: await Doc.listFor(agreement.id),
  });
}

// ---- copy the rates of another customer / division ----------------------------------------------------------------------------
/** GET /division-rates/:id/copy-sources : contracts (with customer, division, phone) the rates can be copied from */
async function copySources(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { sources: await Copy.sources(divisionScopeOf(req), agreement.id) });
}
/** PUT /division-rates/:id/copy  { sourceAgreementId } : copies the vehicle groups, cities, duty charts, allowances and early start / night data into this contract */
async function copyRates(req, res) {
  const agreement = await loadAgreement(req);
  const division = await Rate.divisionCard(agreement.divisionId, divisionScopeOf(req));
  if (!division) throw new AppError(404, "NOT_FOUND", "Division not found.");
  if (!division.billingPatternId) throw badRequest("VALIDATION_ERROR", "This division has no billing pattern yet. Set it on the division's edit page first.");
  const sourceId = Number(req.body?.sourceAgreementId);
  if (!Number.isInteger(sourceId) || sourceId <= 0 || sourceId === agreement.id) throw badRequest("VALIDATION_ERROR", "Choose the customer / division to copy from.");
  const source = await Copy.findSource(sourceId, divisionScopeOf(req));
  if (!source) throw new AppError(404, "NOT_FOUND", "The contract to copy from was not found.");
  const result = await withTransaction(async (tx) => {
    const done = await Copy.copyInto(agreement, division.billingPatternId, source.id, tx);
    if (!done.sets) throw badRequest("NOTHING_TO_COPY", "The selected contract has no rates to copy.");
    return done;
  });
  ok(res, { ...result, source: { customerName: source.customerName, divisionName: source.divisionName, fromDate: source.fromDate, toDate: source.toDate } });
}

module.exports = { copySources, copyRates, documents, addDocument, removeDocument, documentFile, printData, contracts, getCard, saveCard, list, formOptions, get, create, update, file, listSets, setOptions, getSet, createSet, updateSet };
