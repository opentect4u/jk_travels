const config = require("../config");
const Branch = require("../models/branch.model");
const Geo = require("../models/geo.model");
const BranchService = require("../services/branch.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { fullPath, contentTypeOf } = require("../utils/uploads");
const { AppError, badRequest, forbidden } = require("../utils/errors");
const { ok } = require("../utils/response");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid branch id.");
  return id;
};

/** The branch the user asked for, or 404 (also when it is outside their current scope - a branch user cannot even tell it exists). */
async function loadVisible(req) {
  const found = await Branch.findFull(positiveId(req.params.id), scopeFilter(req, "c.company_details_id"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Branch not found.");
  return found;
}
/** Never send stored file names to the browser. */
const publicView = ({ _gstFile, _panFile, _msmeFile, ...rest }) => rest; // eslint-disable-line no-unused-vars

/** GET /branches?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Branch.SORTABLE, defaultSort: "name", searchable: Branch.SEARCHABLE, tieBreaker: "c.company_details_id" });
  const { rows, total } = await Branch.listPage(q, scopeFilter(req, "c.company_details_id"));
  ok(res, listResult(rows, total, q));
}

/** GET /branches/form-options - states and cities for the form's dropdowns. */
async function formOptions(req, res) {
  const [states, cities] = await Promise.all([Geo.listStates(), Geo.listCities()]);
  ok(res, { states, cities, maxFileBytes: config.branch.upload.maxFileBytes, codeLength: { min: config.branch.codeMinLength, max: config.branch.codeMaxLength } });
}

/** GET /branches/code-available?code=ABC&exceptId=3 */
async function codeAvailable(req, res) {
  const code = String(req.query.code ?? "").trim();
  if (!code) throw badRequest("VALIDATION_ERROR", "code is required.");
  ok(res, { available: !(await Branch.codeTaken(code, Number(req.query.exceptId) || 0)) });
}

/** GET /branches/:id */
async function get(req, res) {
  ok(res, publicView(await loadVisible(req)));
}

/** POST /branches (multipart). New branches can only be created in Global mode: a branch-mode user is working inside one branch. */
async function create(req, res) {
  if (req.auth.scope.mode !== config.scope.GLOBAL) throw forbidden("GLOBAL_MODE_REQUIRED", "Switch to Global mode to add a new branch.");
  const id = await BranchService.create(req);
  ok(res, { id }, 201);
}

/** PUT /branches/:id (multipart) */
async function update(req, res) {
  const existing = await loadVisible(req);
  await BranchService.update(req, existing);
  ok(res, { id: existing.id });
}

/** GET /branches/:id/files/:kind  (kind = gst | pan | msme) - the attachment, only for users who may see that branch. */
async function file(req, res) {
  const kind = req.params.kind;
  if (kind !== "gst" && kind !== "pan" && kind !== "msme") throw badRequest("VALIDATION_ERROR", "Unknown attachment.");
  const existing = await loadVisible(req);
  const name = kind === "gst" ? existing._gstFile : kind === "pan" ? existing._panFile : existing._msmeFile;
  if (!name) throw new AppError(404, "NOT_FOUND", "No attachment saved.");
  res.type(contentTypeOf(name)).set("Content-Disposition", `inline; filename="${kind}-${existing.code}${name.slice(name.lastIndexOf("."))}"`);
  res.sendFile(fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "The file is missing on the server." } }));
}

module.exports = { list, formOptions, codeAvailable, get, create, update, file };
