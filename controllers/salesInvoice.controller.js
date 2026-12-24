const Service = require("../services/salesInvoice.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid division.");
  return id;
};

const { stores } = require("../middleware/uploadSalesInvoiceFiles");

const attachmentIdOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid attachment.");
  return id;
};

/** GET /:id/pdf : the invoice as a PDF download. */
async function pdf(req, res) {
  const { buffer, name } = await Service.pdf(req, idOf(req.params.id));
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Content-Length": buffer.length, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" });
  res.end(buffer);
}

/** GET /:id/attachments/:aid/file : stream one attachment (inline). */
async function attachmentFile(req, res) {
  const { name, label } = await Service.attachmentFile(req, idOf(req.params.id), attachmentIdOf(req.params.aid));
  const store = stores.file;
  res.type(store.contentTypeOf(name)).set({ "Content-Disposition": `inline; filename="${label}${name.slice(name.lastIndexOf("."))}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300" });
  res.sendFile(store.fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

async function exportList(req, res) {
  const { buffer, filename, contentType } = await Service.exportExcel(req);
  res.set({ "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.send(buffer);
}

module.exports = {
  exportList,
  pdf,
  attachmentFile,
  track: async (req, res) => ok(res, await Service.track(req, idOf(req.params.id))),
  dispatch: async (req, res) => ok(res, await Service.dispatch(req, idOf(req.params.id)), 201),
  trackUpdate: async (req, res) => ok(res, await Service.trackUpdate(req, idOf(req.params.id)), 201),
  activity: async (req, res) => ok(res, await Service.activity(req, idOf(req.params.id))),
  emailDefaults: async (req, res) => ok(res, await Service.emailDefaults(req, idOf(req.params.id))),
  email: async (req, res) => ok(res, await Service.email(req, idOf(req.params.id))),
  editData: async (req, res) => ok(res, await Service.editData(req, idOf(req.params.id))),
  previewEdit: async (req, res) => ok(res, await Service.previewEdit(req, idOf(req.params.id))),
  update: async (req, res) => ok(res, await Service.update(req, idOf(req.params.id))),
  attachments: async (req, res) => ok(res, await Service.attachments(req, idOf(req.params.id))),
  attach: async (req, res) => ok(res, await Service.attach(req, idOf(req.params.id)), 201),
  detach: async (req, res) => ok(res, await Service.detach(req, idOf(req.params.id), attachmentIdOf(req.params.aid))),
  options: async (req, res) => ok(res, await Service.options(req)),
  division: async (req, res) => ok(res, await Service.divisionLists(req, idOf(req.params.id))),
  list: async (req, res) => ok(res, await Service.list(req)),
  cancel: async (req, res) => ok(res, await Service.cancel(req, idOf(req.params.id))),
  search: async (req, res) => ok(res, await Service.search(req)),
  preview: async (req, res) => ok(res, await Service.preview(req)),
  view: async (req, res) => ok(res, await Service.view(req, idOf(req.params.id))),
  create: async (req, res) => ok(res, await Service.create(req), 201),
};
