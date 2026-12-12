const Service = require("../services/salesInvoice.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid division.");
  return id;
};

module.exports = {
  options: async (req, res) => ok(res, await Service.options(req)),
  division: async (req, res) => ok(res, await Service.divisionLists(req, idOf(req.params.id))),
  search: async (req, res) => ok(res, await Service.search(req)),
  preview: async (req, res) => ok(res, await Service.preview(req)),
  create: async (req, res) => ok(res, await Service.create(req), 201),
};
