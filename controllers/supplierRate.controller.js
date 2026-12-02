const config = require("../config");
const Rate = require("../models/supplierRate.model");
const RateService = require("../services/supplierRate.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadSupplierRateFiles");
const Doc = require("../models/supplierRateDocument.model");
const PrintModel = require("../models/supplierRatePrint.model");
const SupplierView = require("../models/supplierRateView.model");
const DocService = require("../services/supplierRateDocument.service");
const docStores = require("../middleware/uploadSupplierRateDocuments").stores;
const Copy = require("../models/supplierRateCopy.model");
const { withTransaction } = require("../models/MasterModule");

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

// ---- contract documents + the printable rate chart ----------------------------------------------------------------------------
/** GET /supplier-rates/:id/documents */
async function documents(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { documents: await Doc.listFor(agreement.id), max: R.maxDocumentsPerContract, extensions: R.documentUpload.groups.document, maxBytes: R.documentUpload.kinds.document.maxBytes });
}
/** POST /supplier-rates/:id/documents (multipart, field "document") */
async function addDocument(req, res) {
  ok(res, await DocService.add(req, await loadAgreement(req)), 201);
}
/** PUT /supplier-rates/:id/documents/:docId/remove */
async function removeDocument(req, res) {
  const agreement = await loadAgreement(req);
  const docId = positiveId(req.params.docId, "document");
  await DocService.remove(agreement, docId);
  ok(res, { id: docId });
}
/** GET /supplier-rates/:id/documents/:docId/file */
async function documentFile(req, res) {
  const agreement = await loadAgreement(req);
  const doc = await Doc.find(agreement.id, positiveId(req.params.docId, "document"));
  if (!doc) throw new AppError(404, "NOT_FOUND", "Document not found.");
  const store = docStores.document;
  res.type(store.contentTypeOf(doc.fileName)).set({
    "Content-Disposition": `inline; filename="supplier-contract-${agreement.id}-document-${doc.id}${doc.fileName.slice(doc.fileName.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(doc.fileName), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}
/** GET /supplier-rates/:id/print : everything saved under one contract (dates, every rate set with its duty chart, document names) */
async function printData(req, res) {
  const agreement = await loadAgreement(req);
  const contact = await SupplierView.supplierContact(agreement.supplierId);
  ok(res, {
    supplier: { name: agreement.supplierName, owner: agreement.owner, mobile: contact?.mobile ?? "", branchName: agreement.branchName },
    contract: { id: agreement.id, fromDate: agreement.fromDate, toDate: agreement.toDate, period: agreement.period },
    sets: await PrintModel.sets(agreement.id),
    documents: await Doc.listFor(agreement.id),
  });
}

// ---- copy the rates of another supplier ---------------------------------------------------------------------------------------
/** GET /supplier-rates/:id/copy-sources : contracts (with supplier, owner, phone) the rates can be copied from */
async function copySources(req, res) {
  const agreement = await loadAgreement(req);
  ok(res, { sources: await Copy.sources(supplierScopeOf(req), agreement.id) });
}
/** PUT /supplier-rates/:id/copy  { sourceAgreementId } : copies the vehicle groups, cities, duty charts, allowances and early start / night data into this contract */
async function copyRates(req, res) {
  const agreement = await loadAgreement(req);
  const supplier = await Rate.supplierCard(agreement.supplierId, supplierScopeOf(req));
  if (!supplier) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  if (!supplier.billingPatternId) throw badRequest("VALIDATION_ERROR", "This supplier has no billing pattern yet. Set it on the supplier's edit page first.");
  const sourceId = Number(req.body?.sourceAgreementId);
  if (!Number.isInteger(sourceId) || sourceId <= 0 || sourceId === agreement.id) throw badRequest("VALIDATION_ERROR", "Choose the supplier to copy from.");
  const source = await Copy.findSource(sourceId, supplierScopeOf(req));
  if (!source) throw new AppError(404, "NOT_FOUND", "The contract to copy from was not found.");
  const result = await withTransaction(async (tx) => {
    const done = await Copy.copyInto(agreement, supplier.billingPatternId, source.id, tx);
    if (!done.sets) throw badRequest("NOTHING_TO_COPY", "The selected contract has no rates to copy.");
    return done;
  });
  ok(res, { ...result, source: { supplierName: source.supplierName, owner: source.owner, fromDate: source.fromDate, toDate: source.toDate } });
}

module.exports = { copySources, copyRates, documents, addDocument, removeDocument, documentFile, printData, contracts, getCard, saveCard, list, formOptions, get, create, update, file, listSets, setOptions, getSet, createSet, updateSet };
