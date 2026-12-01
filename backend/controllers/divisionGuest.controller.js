const Division = require("../models/division.model");
const Guest = require("../models/divisionGuest.model");
const GuestService = require("../services/divisionGuest.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const positiveId = (raw, what) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what} id.`);
  return id;
};
/** The division (inside the user's scope) these people belong to, or 404. */
async function loadDivision(req) {
  const found = await Division.findFull(positiveId(req.params.id, "division"), scopeFilter(req, "d.company_details_id"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Division not found.");
  return found;
}
const summary = (d) => ({ id: d.id, name: d.name, customerName: d.customerName, active: d.active, branchName: d.branchName });

/** Handlers for one kind: "guests" or "billingGuests". */
function handlers(kind) {
  const k = Guest.KINDS[kind];
  async function loadPerson(req, division) {
    const person = await Guest.findOne(kind, division.id, positiveId(req.params.personId, "person"));
    if (!person) throw new AppError(404, "NOT_FOUND", "Not found.");
    return person;
  }
  return {
    /** GET /divisions/:id/<kind>?page&pageSize&sort&dir&search */
    async list(req, res) {
      const division = await loadDivision(req);
      const q = parseListQuery(req.query, { sortable: Guest.sortable(k), defaultSort: "name", searchable: Guest.searchable(k), tieBreaker: `g.${k.idColumn}` });
      const { rows, total } = await Guest.listPage(kind, division.id, q);
      ok(res, { division: summary(division), ...listResult(rows, total, q) });
    },
    /** GET /divisions/:id/<kind>/:personId */
    async get(req, res) {
      const division = await loadDivision(req);
      ok(res, { division: summary(division), person: await loadPerson(req, division) });
    },
    /** PUT /divisions/:id/<kind>/:personId */
    async update(req, res) {
      const division = await loadDivision(req);
      const person = await loadPerson(req, division);
      await GuestService.update(kind, division.id, person, req.body);
      ok(res, { id: person.id });
    },
  };
}

module.exports = { guests: handlers("guests"), billingGuests: handlers("billingGuests") };
