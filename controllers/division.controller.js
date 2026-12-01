const config = require("../config");
const Division = require("../models/division.model");
const DivisionService = require("../services/division.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

/** A division belongs to a branch (its customer's): branch mode sees that branch's divisions, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "d.company_details_id");
const customerScopeOf = (req) => scopeFilter(req, "c.company_details_id");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid division id.");
  return id;
};

/** The division the user asked for, or 404 (also when it is outside their current scope). */
async function loadVisible(req) {
  const found = await Division.findFull(positiveId(req.params.id), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Division not found.");
  return found;
}

/** GET /divisions?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Division.SORTABLE, defaultSort: "customer", searchable: Division.SEARCHABLE, tieBreaker: "d.company_customer_division_details_id" });
  const { rows, total } = await Division.listPage(q, scopeOf(req), Number.parseInt(req.query.customerId, 10) || null);
  ok(res, listResult(rows, total, q));
}

/** GET /divisions/form-options : the customers a division can be added to */
async function formOptions(req, res) {
  ok(res, { customers: await Division.customerOptions(customerScopeOf(req)), billingPatterns: await Division.billingPatternOptions(), showBranch: req.auth.scope.mode === config.scope.GLOBAL });
}

const get = async (req, res) => ok(res, await loadVisible(req));
const create = async (req, res) => ok(res, await DivisionService.create(req), 201);

/** PUT /divisions/:id */
async function update(req, res) {
  const existing = await loadVisible(req);
  await DivisionService.update(req, existing);
  ok(res, { id: existing.id });
}

module.exports = { list, formOptions, get, create, update };
