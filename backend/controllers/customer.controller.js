const config = require("../config");
const Customer = require("../models/customer.model");
const Branch = require("../models/branch.model");
const CustomerService = require("../services/customer.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

/** A customer belongs to one branch: branch mode sees that branch's customers, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "c.company_details_id");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid customer id.");
  return id;
};

/** The customer the user asked for, or 404 (also when it is outside their current scope). */
async function loadVisible(req) {
  const found = await Customer.findFull(positiveId(req.params.id), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Customer not found.");
  return found;
}

/** GET /customers?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Customer.SORTABLE, defaultSort: "name", searchable: Customer.SEARCHABLE, tieBreaker: "c.company_customer_details_id" });
  const { rows, total } = await Customer.listPage(q, scopeOf(req));
  ok(res, listResult(rows, total, q));
}

/** GET /customers/form-options  (+ ?branchId=&customerId= : the suppliers that can be linked inside that branch) */
async function formOptions(req, res) {
  const inBranch = req.auth.scope.mode === config.scope.BRANCH;
  const branches = inBranch ? [await Branch.findById(req.auth.scope.branchId)].filter(Boolean) : await Branch.listAll();
  const branchId = inBranch ? req.auth.scope.branchId : Number(req.query.branchId) || 0;
  const customerId = Number(req.query.customerId) || 0;
  if (customerId && !(await Customer.findFull(customerId, scopeOf(req)))) throw new AppError(404, "NOT_FOUND", "Customer not found."); // only for a customer the user may see
  ok(res, {
    branches, branchLocked: inBranch, activeBranchId: inBranch ? req.auth.scope.branchId : null,
    suppliers: branchId ? await Customer.supplierOptions(branchId, customerId) : [],
  });
}

/** GET /customers/:id */
async function get(req, res) {
  ok(res, await loadVisible(req));
}

/** POST /customers */
async function create(req, res) {
  ok(res, await CustomerService.create(req), 201);
}

/** PUT /customers/:id */
async function update(req, res) {
  const existing = await loadVisible(req);
  await CustomerService.update(req, existing);
  ok(res, { id: existing.id });
}

module.exports = { list, formOptions, get, create, update };
