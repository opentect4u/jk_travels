const Service = require("../services/groupBooking.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid group.");
  return id;
};

const list = async (req, res) => ok(res, await Service.list(req));
const get = async (req, res) => ok(res, await Service.get(req, idOf(req.params.id)));
const create = async (req, res) => ok(res, await Service.create(req), 201);
const preview = async (req, res) => ok(res, await Service.preview(req, idOf(req.params.id)));
const upload = async (req, res) => ok(res, await Service.upload(req, idOf(req.params.id)));
const template = async (req, res) => {
  const { buffer, fileName } = await Service.template(req, idOf(req.params.id));
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("Cache-Control", "no-store");
  res.end(buffer);
};

module.exports = { list, get, create, preview, upload, template };
