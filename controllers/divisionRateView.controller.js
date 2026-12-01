const Division = require("../models/division.model");
const RateView = require("../models/divisionRateView.model");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const positiveId = (raw, what) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what} id.`);
  return id;
};
/** The division (inside the user's scope) whose rates are viewed, or 404. */
async function loadDivision(req) {
  const found = await Division.findFull(positiveId(req.params.id, "division"), scopeFilter(req, "d.company_details_id"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Division not found.");
  return found;
}
const summary = (d) => ({ id: d.id, name: d.name, customerName: d.customerName, active: d.active, branchName: d.branchName });

/** GET /divisions/:id/rate-view : the division and its agreements (newest first) */
async function agreements(req, res) {
  const division = await loadDivision(req);
  ok(res, { division: summary(division), agreements: await RateView.agreements(division.id) });
}

/** GET /divisions/:id/rate-view/:agreementId : the rate sets of one agreement, each with its duty chart */
async function agreement(req, res) {
  const division = await loadDivision(req);
  const found = await RateView.findAgreement(division.id, positiveId(req.params.agreementId, "agreement"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Agreement not found.");
  ok(res, { division: summary(division), agreement: found, sets: await RateView.sets(found.id) });
}

module.exports = { agreements, agreement };
