const Supplier = require("../models/supplier.model");
const Address = require("../models/supplierAddress.model");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { stores } = require("../middleware/uploadSupplierAddressFiles");

/** GET /suppliers/:id/address/file : the GST certificate, only for users who may see the supplier */
async function file(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", "Invalid supplier id.");
  const supplier = await Supplier.findFull(id, scopeFilter(req, "v.company_details_id"));
  if (!supplier) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  const existing = await Address.findOne(supplier.id);
  if (!existing?._file) throw new AppError(404, "NOT_FOUND", "No file saved.");
  const store = stores.gstAttach;
  res.type(store.contentTypeOf(existing._file)).set({
    "Content-Disposition": `inline; filename="gst-${supplier.id}${existing._file.slice(existing._file.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(existing._file), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

module.exports = { file };
