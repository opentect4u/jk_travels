const Service = require("../services/salesDuty.service");
const Close = require("../services/salesDutyClose.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid booking.");
  return id;
};

module.exports = {
  list: async (req, res) => ok(res, await Service.list(req)),
  options: async (req, res) => ok(res, await Service.options(req)),
  view: async (req, res) => ok(res, await Service.view(req, idOf(req.params.id))),
  closeForm: async (req, res) => ok(res, await Close.form(req, idOf(req.params.id))),
  closePrice: async (req, res) => ok(res, await Close.price(req, idOf(req.params.id))),
  close: async (req, res) => ok(res, await Close.close(req, idOf(req.params.id)), 201),
  cancelReceived: async (req, res) => ok(res, await Service.cancelReceived(req, idOf(req.params.id))),
};
