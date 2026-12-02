const config = require("../config");
const Supplier = require("../models/supplier.model");
const Branch = require("../models/branch.model");
const Address = require("../models/supplierAddress.model");
const SupplierService = require("../services/supplier.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

/** A supplier belongs to one branch: branch mode sees that branch's suppliers, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "v.company_details_id");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid supplier id.");
  return id;
};

async function loadVisible(req) {
  const found = await Supplier.findFull(positiveId(req.params.id), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  return found;
}

/** GET /suppliers?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Supplier.SORTABLE, defaultSort: "name", searchable: Supplier.SEARCHABLE, tieBreaker: "v.vendor_details_id" });
  const { rows, total } = await Supplier.listPage(q, scopeOf(req));
  ok(res, listResult(rows, total, q));
}

/** GET /suppliers/form-options  (+ ?branchId=&supplierId= : the customers that can be linked inside that branch) */
async function formOptions(req, res) {
  const inBranch = req.auth.scope.mode === config.scope.BRANCH;
  const branches = inBranch ? [await Branch.findById(req.auth.scope.branchId)].filter(Boolean) : await Branch.listAll();
  const branchId = inBranch ? req.auth.scope.branchId : Number(req.query.branchId) || 0;
  const supplierId = Number(req.query.supplierId) || 0;
  if (supplierId && !(await Supplier.findFull(supplierId, scopeOf(req)))) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  ok(res, {
    branches, branchLocked: inBranch, activeBranchId: inBranch ? req.auth.scope.branchId : null,
    customers: branchId ? await Supplier.customerOptions(branchId, supplierId) : [], accountTypes: await Supplier.accountTypes(), billingPatterns: await Supplier.billingPatternOptions(),
    ...(await Address.places()), maxPercent: config.supplierAddress.maxPercent,
    file: { label: config.supplierAddress.upload.kinds.gstAttach.label, maxBytes: config.supplierAddress.upload.kinds.gstAttach.maxBytes, extensions: config.supplierAddress.upload.groups.document },
    panFile: { label: config.supplierAddress.upload.kinds.panAttach.label, maxBytes: config.supplierAddress.upload.kinds.panAttach.maxBytes, extensions: config.supplierAddress.upload.groups.document },
  });
}

/** GET /suppliers/:id : the supplier with its one address (or null); stored file names never leave the server */
async function get(req, res) {
  const supplier = await loadVisible(req);
  const { _file, _panFile, ...address } = (await Address.findOne(supplier.id)) ?? {}; // eslint-disable-line no-unused-vars
  ok(res, { ...supplier, address: address.id ? address : null });
}
const create = async (req, res) => ok(res, await SupplierService.create(req), 201);

async function update(req, res) {
  const existing = await loadVisible(req);
  await SupplierService.update(req, existing);
  ok(res, { id: existing.id });
}

module.exports = { list, formOptions, get, create, update };
