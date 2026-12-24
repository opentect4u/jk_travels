const Service = require("../services/salesDuty.service");
const Close = require("../services/salesDutyClose.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid booking.");
  return id;
};

const { stores } = require("../middleware/uploadSalesDutyFiles");

/** GET /:id/file/:kind : stream one attachment of the duty slip (inline) for users who may see the booking. */
async function file(req, res) {
  const { name, label } = await Close.fileOf(req, idOf(req.params.id), String(req.params.kind));
  const store = stores.slip;
  res.type(store.contentTypeOf(name)).set({
    "Content-Disposition": `inline; filename="${label}${name.slice(name.lastIndexOf("."))}"`,
    "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

module.exports = {
  files: async (req, res) => ok(res, await Close.filesOf(req, idOf(req.params.id))),
  file,
  list: async (req, res) => ok(res, await Service.list(req)),
  options: async (req, res) => ok(res, await Service.options(req)),
  guestNames: async (req, res) => ok(res, await require("../services/bookingList.service").guestNames(req)),
  view: async (req, res) => ok(res, await Service.view(req, idOf(req.params.id))),
  closeForm: async (req, res) => ok(res, await Close.form(req, idOf(req.params.id))),
  closePrice: async (req, res) => ok(res, await Close.price(req, idOf(req.params.id))),
  close: async (req, res) => ok(res, await Close.close(req, idOf(req.params.id)), 201),
  editForm: async (req, res) => ok(res, await Close.editForm(req, idOf(req.params.id))),
  editPrice: async (req, res) => ok(res, await Close.editPrice(req, idOf(req.params.id))),
  slip: async (req, res) => ok(res, await Close.slip(req, idOf(req.params.id))),
  reopen: async (req, res) => ok(res, await Close.reopen(req, idOf(req.params.id))),
  edit: async (req, res) => ok(res, await Close.edit(req, idOf(req.params.id))),
  cancelReceived: async (req, res) => ok(res, await Service.cancelReceived(req, idOf(req.params.id))),
};
