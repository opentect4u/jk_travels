const Supplier = require("../models/supplier.model");
const Address = require("../models/supplierAddress.model");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { stores } = require("../middleware/uploadSupplierAddressFiles");

/** The supplier's address, only for users who may see the supplier. */
async function loadAddress(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid supplier id.");
  const supplier = await Supplier.findFull(id, scopeFilter(req, "v.company_details_id"));
  if (!supplier) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  return { supplier, address: await Address.findOne(supplier.id) };
}

/** Stream one saved document inline. */
const send = (res, store, name, downloadAs) => {
  res.type(store.contentTypeOf(name)).set({
    "Content-Disposition": `inline; filename="${downloadAs}${name.slice(name.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(name), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
};

/** GET /suppliers/:id/address/file : the GST certificate */
async function file(req, res) {
  const { supplier, address } = await loadAddress(req);
  if (!address?._file) throw new AppError(404, "NOT_FOUND", "No file saved.");
  send(res, stores.gstAttach, address._file, `gst-${supplier.id}`);
}

/** GET /suppliers/:id/address/pan-file : the PAN card */
async function panFile(req, res) {
  const { supplier, address } = await loadAddress(req);
  if (!address?._panFile) throw new AppError(404, "NOT_FOUND", "No file saved.");
  send(res, stores.panAttach, address._panFile, `pan-${supplier.id}`);
}

module.exports = { file, panFile };
