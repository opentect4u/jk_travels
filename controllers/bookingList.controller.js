const Service = require("../services/bookingList.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw, what = "booking") => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what}.`);
  return id;
};

const formOptions = async (req, res) => ok(res, await Service.formOptions(req));
const list = async (req, res) => ok(res, await Service.list(req));
const view = async (req, res) => ok(res, await Service.view(req, idOf(req.params.id)));
const setLabels = async (req, res) => ok(res, await Service.setLabels(req, idOf(req.params.id)));
const setRemarks = async (req, res) => ok(res, await Service.setRemarks(req, idOf(req.params.id)));
const cancel = async (req, res) => ok(res, await Service.cancel(req, idOf(req.params.id)));
const addGuest = async (req, res) => ok(res, await Service.addGuest(req, idOf(req.params.id)), 201);
const removeGuest = async (req, res) => ok(res, await Service.removeGuest(req, idOf(req.params.id), idOf(req.params.guestId, "guest")));
const clone = async (req, res) => ok(res, await Service.clone(req, idOf(req.params.id)), 201);
const printDutySlip = async (req, res) => ok(res, await Service.printed(req, idOf(req.params.id), "dutySlip"));
const printPlacard = async (req, res) => ok(res, await Service.printed(req, idOf(req.params.id), "placard"));

module.exports = { formOptions, list, view, setLabels, setRemarks, cancel, addGuest, removeGuest, clone, printDutySlip, printPlacard };
