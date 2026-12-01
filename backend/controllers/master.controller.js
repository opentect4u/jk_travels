const config = require("../config");
const Master = require("../models/master.model");
const Branch = require("../models/branch.model");
const MasterService = require("../services/master.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

/** Branch scope of the list: branch records of the active branch + global ones (0). Shared tables have no branch: no filter. */
const scopeOf = (def, req) => (def.branchColumn ? scopeFilter(req, `t.${def.branchColumn}`, { includeGlobal: true }) : { sql: "TRUE", params: [] });

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid id.");
  return id;
};
const withRights = (req, row) => ({ ...row, canEdit: MasterService.canEditRecord(req, row) });

async function loadVisible(req) {
  const found = await Master.findById(req.master, positiveId(req.params.id), scopeOf(req.master, req));
  if (!found) throw new AppError(404, "NOT_FOUND", `${req.master.label} not found.`);
  return found;
}

/** GET /masters/:slug?page&pageSize&sort&dir&search */
async function list(req, res) {
  const def = req.master;
  const q = parseListQuery(req.query, { sortable: Master.sortableOf(def, req), defaultSort: def.list.defaultSort, searchable: Master.searchableOf(def), tieBreaker: `t.${def.idColumn}` });
  const { rows, total } = await Master.listPage(def, q, scopeOf(def, req), req);
  ok(res, listResult(rows.map((r) => withRights(req, r)), total, q));
}

/** GET /masters/:slug/form-options - dropdown data of the form and how the branch choice behaves. */
async function formOptions(req, res) {
  const def = req.master;
  const lookups = {};
  for (const f of def.fields) if (f.type === "select") lookups[f.key] = await Master.lookupRows(f);
  const inBranch = req.auth.scope.mode === config.scope.BRANCH;
  ok(res, {
    lookups,
    hasBranch: Boolean(def.branchColumn),
    // branch mode: the record always belongs to the active branch; Global mode: the Superadmin picks a branch or "Global"
    branchLocked: inBranch,
    branches: def.branchColumn ? (inBranch ? [await Branch.findById(req.auth.scope.branchId)].filter(Boolean) : await Branch.listAll()) : [],
    activeBranchId: inBranch ? req.auth.scope.branchId : null,
    globalBranchId: config.scope.globalBranchId,
  });
}

/** GET /masters/:slug/:id */
async function get(req, res) {
  ok(res, withRights(req, await loadVisible(req)));
}

/** POST /masters/:slug */
async function create(req, res) {
  ok(res, await MasterService.create(req.master, req), 201);
}

/** PUT /masters/:slug/:id */
async function update(req, res) {
  const existing = await loadVisible(req);
  await MasterService.update(req.master, req, existing);
  ok(res, { id: existing.id });
}

module.exports = { list, formOptions, get, create, update };
