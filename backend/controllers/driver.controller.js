const config = require("../config");
const Driver = require("../models/driver.model");
const Branch = require("../models/branch.model");
const DriverService = require("../services/driver.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadDriverFiles");

const D = config.driver;
/** A driver belongs to one real branch: branch mode sees that branch's drivers, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "d.company_details_id");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid driver id.");
  return id;
};

/** The driver the user asked for, or 404 (also when it is outside their current scope). */
async function loadVisible(req) {
  const found = await Driver.findFull(positiveId(req.params.id), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Driver not found.");
  return found;
}
/** Never send stored file names to the browser. */
const publicView = ({ _files, ...rest }) => rest; // eslint-disable-line no-unused-vars

/** GET /drivers?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Driver.SORTABLE, defaultSort: "name", searchable: Driver.SEARCHABLE, tieBreaker: "d.driver_details_id" });
  const { rows, total } = await Driver.listPage(q, scopeOf(req));
  ok(res, listResult(rows, total, q));
}

/** GET /drivers/form-options */
async function formOptions(req, res) {
  const inBranch = req.auth.scope.mode === config.scope.BRANCH;
  ok(res, {
    branches: inBranch ? [await Branch.findById(req.auth.scope.branchId)].filter(Boolean) : await Branch.listAll(),
    branchLocked: inBranch, // in branch mode a driver always belongs to the active branch
    activeBranchId: inBranch ? req.auth.scope.branchId : null,
    licenceWarnDays: D.licenceWarnDays,
    files: Object.fromEntries(Object.entries(D.upload.kinds).map(([kind, k]) => [kind, { label: k.label, maxBytes: k.maxBytes, extensions: D.upload.groups[k.group] }])),
  });
}

/** GET /drivers/:id */
async function get(req, res) {
  ok(res, publicView(await loadVisible(req)));
}

/** POST /drivers (multipart) */
async function create(req, res) {
  ok(res, await DriverService.create(req), 201);
}

/** PUT /drivers/:id (multipart) */
async function update(req, res) {
  const existing = await loadVisible(req);
  await DriverService.update(req, existing);
  ok(res, { id: existing.id });
}

/** GET /drivers/:id/files/:kind  (kind = image | dl | aadhar | pan | voterId) */
async function file(req, res) {
  const kind = req.params.kind;
  if (!Object.hasOwn(D.upload.kinds, kind)) throw badRequest("VALIDATION_ERROR", "Unknown file.");
  const existing = await loadVisible(req);
  const name = existing._files[kind];
  if (!name) throw new AppError(404, "NOT_FOUND", "No file saved.");
  const store = stores[kind];
  res.type(store.contentTypeOf(name)).set({
    "Content-Disposition": `inline; filename="${kind}-${existing.id}${name.slice(name.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300", // a re-upload gets a new file name, and the list adds ?v=<hash>
  });
  res.sendFile(store.fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

module.exports = { list, formOptions, get, create, update, file };
