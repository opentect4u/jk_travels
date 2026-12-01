const config = require("../config");
const Division = require("../models/division.model");
const Address = require("../models/divisionAddress.model");
const AddressService = require("../services/divisionAddress.service");
const { scopeFilter } = require("../utils/scope");
const { AppError, badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");
const { stores } = require("../middleware/uploadDivisionAddressFiles");

const A = config.divisionAddress;
const positiveId = (raw, what) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what} id.`);
  return id;
};
/** The division (inside the user's scope) these addresses belong to, or 404. */
async function loadDivision(req) {
  const found = await Division.findFull(positiveId(req.params.id, "division"), scopeFilter(req, "d.company_details_id"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Division not found.");
  return found;
}
async function loadAddress(req, division) {
  const found = await Address.findFull(division.id, positiveId(req.params.addressId, "address"));
  if (!found) throw new AppError(404, "NOT_FOUND", "Address not found.");
  return found;
}
/** Never send stored file names to the browser. */
const publicView = ({ _file, ...rest }) => rest; // eslint-disable-line no-unused-vars
const divisionSummary = (d) => ({ id: d.id, name: d.name, customerName: d.customerName, active: d.active, branchName: d.branchName });

/** GET /divisions/:id/addresses */
async function list(req, res) {
  const division = await loadDivision(req);
  ok(res, { division: divisionSummary(division), addresses: await Address.listFor(division.id) });
}
/** GET /divisions/:id/addresses/form-options */
async function formOptions(req, res) {
  const division = await loadDivision(req);
  ok(res, { division: divisionSummary(division), ...(await Address.places()),
    file: { label: A.upload.kinds.gstAttach.label, maxBytes: A.upload.kinds.gstAttach.maxBytes, extensions: A.upload.groups.document } });
}
/** GET /divisions/:id/addresses/:addressId */
async function get(req, res) {
  const division = await loadDivision(req);
  ok(res, { division: divisionSummary(division), address: publicView(await loadAddress(req, division)) });
}
/** POST /divisions/:id/addresses (multipart) */
async function create(req, res) {
  ok(res, await AddressService.create(req, await loadDivision(req)), 201);
}
/** PUT /divisions/:id/addresses/:addressId (multipart) */
async function update(req, res) {
  const division = await loadDivision(req);
  const existing = await loadAddress(req, division);
  await AddressService.update(req, division, existing);
  ok(res, { id: existing.id });
}
/** GET /divisions/:id/addresses/:addressId/file : the GST certificate, only for users who may see the division */
async function file(req, res) {
  const division = await loadDivision(req);
  const existing = await loadAddress(req, division);
  if (!existing._file) throw new AppError(404, "NOT_FOUND", "No file saved.");
  const store = stores.gstAttach;
  res.type(store.contentTypeOf(existing._file)).set({
    "Content-Disposition": `inline; filename="gst-${existing.id}${existing._file.slice(existing._file.lastIndexOf("."))}"`,
    "Cache-Control": "private, max-age=300",
  });
  res.sendFile(store.fullPath(existing._file), (err) => err && !res.headersSent && res.status(404).json({ success: false, error: { code: "FILE_MISSING", message: "The file is missing on the server." } }));
}

module.exports = { list, formOptions, get, create, update, file };
