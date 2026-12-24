const Service = require("../services/purchaseInvoice.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadPurchaseInvoiceFiles");

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid id.");
  return id;
};

/** GET /:id/file : stream the supplier's bill (inline). */
async function file(req, res) {
  const { name, label } = await Service.fileOf(req, idOf(req.params.id));
  const store = stores.attachment;
  res.type(store.contentTypeOf(name)).set({
    "Content-Disposition": `inline; filename="${label}${name.slice(name.lastIndexOf("."))}"`,
    "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

async function pdf(req, res) {
  const { buffer, name } = await Service.pdf(req, idOf(req.params.id));
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.send(buffer);
}

module.exports = {
  pdf,
  activity: async (req, res) => ok(res, await Service.activity(req, idOf(req.params.id))),
  emailDefaults: async (req, res) => ok(res, await Service.emailDefaults(req, idOf(req.params.id))),
  email: async (req, res) => ok(res, await Service.email(req, idOf(req.params.id))),
  options: async (req, res) => ok(res, await Service.options(req)),
  cities: async (req, res) => ok(res, await Service.cities(req, idOf(req.params.id))),
  search: async (req, res) => ok(res, await Service.search(req)),
  file,
  preview: async (req, res) => ok(res, await Service.preview(req)),
  list: async (req, res) => ok(res, await Service.list(req)),
  view: async (req, res) => ok(res, await Service.view(req, idOf(req.params.id))),
  cancel: async (req, res) => ok(res, await Service.cancel(req, idOf(req.params.id))),
  create: async (req, res) => ok(res, await Service.create(req), 201),
};
