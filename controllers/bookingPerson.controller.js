const config = require("../config");
const Person = require("../models/bookingPerson.model");
const PersonService = require("../services/bookingPerson.service");
const { parseListQuery, listResult } = require("../utils/listQuery");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

/** A person belongs to the branch of their division: branch mode sees that branch's people, Global mode sees all. */
const scopeOf = (req) => scopeFilter(req, "d.company_details_id");

const positiveId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid booking person id.");
  return id;
};

async function loadVisible(req) {
  const found = await Person.findFull(positiveId(req.params.id), scopeOf(req));
  if (!found) throw new AppError(404, "NOT_FOUND", "Booking person not found.");
  return found;
}

/** GET /booking-persons?page&pageSize&sort&dir&search */
async function list(req, res) {
  const q = parseListQuery(req.query, { sortable: Person.SORTABLE, defaultSort: "customer", searchable: Person.SEARCHABLE, tieBreaker: "p.booking_person_details_id" });
  const { rows, total } = await Person.listPage(q, scopeOf(req));
  ok(res, listResult(rows, total, q));
}

/** GET /booking-persons/form-options */
async function formOptions(req, res) {
  ok(res, { divisions: await Person.divisionOptions(scopeOf(req)), showBranch: req.auth.scope.mode === config.scope.GLOBAL, maxPeople: config.bookingPerson.maxPeoplePerSave });
}

const get = async (req, res) => ok(res, await loadVisible(req));
const create = async (req, res) => ok(res, await PersonService.create(req), 201);

async function update(req, res) {
  const existing = await loadVisible(req);
  await PersonService.update(req, existing);
  ok(res, { id: existing.id });
}

module.exports = { list, formOptions, get, create, update };
