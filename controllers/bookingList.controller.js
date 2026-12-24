const Service = require("../services/bookingList.service");
const Allot = require("../services/bookingAllot.service");
const { badRequest } = require("../utils/errors");
const { ok } = require("../utils/response");

const idOf = (raw, what = "booking") => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("VALIDATION_ERROR", `Invalid ${what}.`);
  return id;
};

const guestNames = async (req, res) => ok(res, await Service.guestNames(req));
const formOptions = async (req, res) => ok(res, await Service.formOptions(req));
const download = async (req, res) => {
  const { buffer, filename, contentType } = await Service.download(req);
  res.set({ "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.send(buffer);
};
const list = async (req, res) => ok(res, await Service.list(req));
const Edit = require("../services/bookingEdit.service");
const editGet = async (req, res) => ok(res, await Edit.get(req, idOf(req.params.id)));
const editPrice = async (req, res) => ok(res, await Edit.price(req, idOf(req.params.id)));
const editSave = async (req, res) => ok(res, await Edit.update(req, idOf(req.params.id)));
const view = async (req, res) => ok(res, await Service.view(req, idOf(req.params.id)));
const setLabels = async (req, res) => ok(res, await Service.setLabels(req, idOf(req.params.id)));
const setRemarks = async (req, res) => ok(res, await Service.setRemarks(req, idOf(req.params.id)));
const cancel = async (req, res) => ok(res, await Service.cancel(req, idOf(req.params.id)));
const unconfirm = async (req, res) => ok(res, await Service.setConfirmed(req, idOf(req.params.id), false));
const confirm = async (req, res) => ok(res, await Service.setConfirmed(req, idOf(req.params.id), true));
const allotOptions = async (req, res) => ok(res, await Allot.options(req, idOf(req.params.id)));
const allotSupplierDetails = async (req, res) => ok(res, await Allot.supplierDetails(req, idOf(req.params.id), idOf(req.params.supplierId, "supplier")));
const allotPartsOptions = async (req, res) => ok(res, await Allot.supplierPartsOptions(req, idOf(req.params.id)));
const allotParts = async (req, res) => ok(res, await Allot.setSupplierParts(req, idOf(req.params.id)));
const allotClear = async (req, res) => ok(res, await Allot.clearAllotment(req, idOf(req.params.id)));
const allotOwn = async (req, res) => ok(res, await Allot.allotOwn(req, idOf(req.params.id)));
const allotSupplier = async (req, res) => ok(res, await Allot.allotSupplier(req, idOf(req.params.id)));
const confirmationOptions = async (req, res) => ok(res, await Service.confirmationOptions(req, idOf(req.params.id)));
const sendConfirmation = async (req, res) => ok(res, await Service.sendConfirmation(req, idOf(req.params.id)));
const detailsOptions = async (req, res) => ok(res, await Service.detailsOptions(req, idOf(req.params.id)));
const sendDetails = async (req, res) => ok(res, await Service.sendDetails(req, idOf(req.params.id)));
const vehicleOptions = async (req, res) => ok(res, await Service.confirmationOptions(req, idOf(req.params.id), "vehicle"));
const sendVehicle = async (req, res) => ok(res, await Service.sendConfirmation(req, idOf(req.params.id), "vehicle"));
const slipReceived = async (req, res) => ok(res, await Service.slipReceived(req, idOf(req.params.id)));
const undispatch = async (req, res) => ok(res, await Service.undispatch(req, idOf(req.params.id)));
const dispatch = async (req, res) => ok(res, await Service.dispatch(req, idOf(req.params.id)));
const guestSuggestions = async (req, res) => ok(res, await Service.guestSuggestions(req, idOf(req.params.id), req.query.q));
const addGuest = async (req, res) => ok(res, await Service.addGuest(req, idOf(req.params.id)), 201);
const removeGuest = async (req, res) => ok(res, await Service.removeGuest(req, idOf(req.params.id), idOf(req.params.guestId, "guest")));
const clone = async (req, res) => ok(res, await Service.clone(req, idOf(req.params.id)), 201);
const printDutySlip = async (req, res) => ok(res, await Service.printed(req, idOf(req.params.id), "dutySlip"));
const printPlacard = async (req, res) => ok(res, await Service.printed(req, idOf(req.params.id), "placard"));

module.exports = { guestNames, download, editGet, editPrice, editSave, formOptions, list, view, setLabels, setRemarks, cancel, dispatch, undispatch, slipReceived, confirmationOptions, sendConfirmation, detailsOptions, sendDetails, vehicleOptions, sendVehicle, unconfirm, confirm, allotOptions, allotSupplierDetails, allotOwn, allotSupplier, allotClear, allotPartsOptions, allotParts, addGuest, guestSuggestions, removeGuest, clone, printDutySlip, printPlacard };
