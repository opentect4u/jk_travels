const config = require("../config");
const Employee = require("../models/employee.model");
const Branch = require("../models/branch.model");
const EmployeeService = require("../services/employee.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilterViaLink } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadEmployeeFiles");

const E = config.employee;
const scopeOf = (req) => scopeFilterViaLink(req, "e.employee_details_id");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid employee id.");
  return id;
};

/** The employee the user asked for, or 404 (also when it is outside their current scope). */
async function loadVisible(req) {
  const found = await Employee.findFull(positiveId(req.params.id), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Employee not found.");
  return found;
}

/** Strip internals and add what the screens need to know about THIS user's rights over the employee. */
function publicView(emp, actor) {
  const { _files, roleLevel, userId, ...rest } = emp; // eslint-disable-line no-unused-vars
  return {
    ...rest,
    isSelf: emp.id === actor.employeeId,
    canEdit: EmployeeService.canManage(actor, emp),
    canEditCode: E.codeEditRoles.includes(actor.role),
  };
}

/** GET /employees?page&pageSize&sort&dir&search */
async function list(req, res) {
  const actor = req.auth.user;
  const q = parseListQuery(req.query, { sortable: Employee.SORTABLE, defaultSort: "empCode", searchable: Employee.SEARCHABLE, tieBreaker: "e.employee_details_id" });
  const { rows, total } = await Employee.listPage(q, scopeOf(req));
  const withRights = rows.map(({ roleLevel, ...r }) => ({ ...r, isSelf: r.id === actor.employeeId, canEdit: EmployeeService.canManage(actor, { id: r.id, roleLevel }) }));
  ok(res, listResult(withRights, total, q));
}

/** GET /employees/form-options - everything the add / edit form needs besides the employee itself. */
async function formOptions(req, res) {
  const actor = req.auth.user;
  const scope = req.auth.scope;
  const inBranch = scope.mode === config.scope.BRANCH;
  const branches = inBranch ? [await Branch.findById(scope.branchId)].filter(Boolean) : await Branch.listAll();
  ok(res, {
    branches,
    branchesLocked: inBranch, // in branch mode an employee can only be attached to the active branch
    roles: await EmployeeService.assignableRoles(actor),
    nextEmpCode: await Employee.nextCode(),
    canEditCode: E.codeEditRoles.includes(actor.role),
    codeRange: { min: E.codeMin, max: E.codeMax },
    passwordMinLength: config.auth.password.newPasswordMinLength,
    files: Object.fromEntries(Object.entries(E.upload.kinds).map(([kind, k]) => [kind, { label: k.label, maxBytes: k.maxBytes, extensions: E.upload.groups[k.group] }])),
  });
}

/** GET /employees/:id */
async function get(req, res) {
  ok(res, publicView(await loadVisible(req), req.auth.user));
}

/** POST /employees (multipart) */
async function create(req, res) {
  ok(res, await EmployeeService.create(req), 201);
}

/** PUT /employees/:id (multipart) */
async function update(req, res) {
  const existing = await loadVisible(req);
  await EmployeeService.update(req, existing);
  ok(res, { id: existing.id });
}

/** GET /employees/:id/files/:kind  (kind = image | signature | aadhar | pan | voterId) - only for users who may see that employee. */
async function file(req, res) {
  const kind = req.params.kind;
  if (!Object.hasOwn(E.upload.kinds, kind)) throw badRequest("VALIDATION_ERROR", "Unknown file.");
  const existing = await loadVisible(req);
  const name = existing._files[kind];
  if (!name) throw new AppError(404, "NOT_FOUND", "No file saved.");
  const store = stores[kind];
  res.type(store.contentTypeOf(name)).set({
    "Content-Disposition": `inline; filename="${kind}-${existing.empCode}${name.slice(name.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300", // a re-upload gets a new file name, and the list adds ?v=<hash>
  });
  res.sendFile(store.fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

module.exports = { list, formOptions, get, create, update, file };
