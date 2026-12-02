const config = require("../config");
const Audit = require("../models/audit.model");
const AuditService = require("../services/audit.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const A = config.audit;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid record id.");
  return id;
};

/** POST /audit/events  { events: [{ type, label, path, kind }] }  : what the user's browser reports (clicks, opened screens). */
async function events(req, res) {
  ok(res, await AuditService.recordClientEvents(req, req.body?.events));
}

/** GET /audit?page&pageSize&sort&dir&search&actionType&level&from&to&includeDeleted=1 */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Audit.SORTABLE, defaultSort: "time", defaultDir: "desc", searchable: Audit.SEARCHABLE, tieBreaker: "a.audit_trail_id DESC" });
  const filters = {
    actionType: Object.values(A.actions).includes(req.query.actionType) ? req.query.actionType : undefined,
    level: Object.values(A.levels).includes(req.query.level) ? req.query.level : undefined,
    from: DAY.test(req.query.from) ? req.query.from : undefined,
    to: DAY.test(req.query.to) ? req.query.to : undefined,
    includeDeleted: req.query.includeDeleted === "1",
  };
  const { rows, total } = await Audit.listPage(q, filters);
  ok(res, { ...listResult(rows, total, q), actionTypes: Object.values(A.actions) });
}

/** DELETE /audit/:id  { reason } : a SOFT delete (the record stays, flagged with who deleted it, when and why). */
async function remove(req, res) {
  await AuditService.softDelete(req, positiveId(req.params.id), req.body?.reason);
  ok(res, { deleted: true });
}

module.exports = { events, list, remove };
