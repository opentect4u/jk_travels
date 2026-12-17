const Service = require("../services/groupBooking.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid group.");
  return id;
};

const options = async (req, res) => ok(res, await Service.options(req));
const update = async (req, res) => ok(res, await Service.update(req, idOf(req.params.id)));
const cancelBookings = async (req, res) => ok(res, await Service.cancelBookings(req, idOf(req.params.id)));
const bookings = async (req, res) => ok(res, await Service.bookings(req, idOf(req.params.id)));
const removeBookings = async (req, res) => ok(res, await Service.removeBookings(req, idOf(req.params.id)));
const addBookings = async (req, res) => ok(res, await Service.addBookings(req, idOf(req.params.id)));
const supplierBookings = async (req, res) => ok(res, await Service.supplierBookings(req, idOf(req.params.id)));
const allotSupplier = async (req, res) => ok(res, await Service.allotSupplier(req, idOf(req.params.id)));
const supplierExcel = async (req, res) => {
  const { buffer, fileName } = await Service.supplierExcel(req, idOf(req.params.id));
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("Cache-Control", "no-store");
  res.end(buffer);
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

module.exports = { supplierBookings, supplierExcel, allotSupplier, list, get, create, preview, upload, template, options, update, cancelBookings, bookings, removeBookings, addBookings };
