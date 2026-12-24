const router = require("express").Router();
const ctrl = require("../controllers/bookingList.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");

// A valid session and a chosen scope; each route then names the operation of the "upcoming-bookings" page it needs.
const PAGE = "upcoming-bookings";
router.use(authenticate, requireScope);

router.get("/guest-names", permit(PAGE, "view"), ctrl.guestNames);
router.get("/form-options", permit(PAGE, "view"), ctrl.formOptions);
router.get("/", permit(PAGE, "view"), ctrl.list);
router.get("/export", permit(PAGE, "export"), ctrl.download); // before "/:id"
router.get("/:id/edit", permit(PAGE, "edit"), ctrl.editGet);
router.get("/:id/edit/price", permit(PAGE, "edit"), ctrl.editPrice);
router.put("/:id/edit", csrfProtection, permit(PAGE, "edit"), ctrl.editSave);
router.get("/:id", permit(PAGE, "view"), ctrl.view);

router.put("/:id/labels", csrfProtection, permit(PAGE, "labels"), ctrl.setLabels);
router.put("/:id/remarks", csrfProtection, permit(PAGE, "remarks"), ctrl.setRemarks);
router.post("/:id/cancel", csrfProtection, permit(PAGE, "cancel"), ctrl.cancel);
router.get("/:id/allot-options", permit(PAGE, "allot"), ctrl.allotOptions);
router.get("/:id/allot-suppliers/:supplierId", permit(PAGE, "allot"), ctrl.allotSupplierDetails);
router.get("/:id/allot-parts", permit(PAGE, "allot"), ctrl.allotPartsOptions);
router.post("/:id/allot/parts", csrfProtection, permit(PAGE, "allot"), ctrl.allotParts);
router.post("/:id/allot/clear", csrfProtection, permit(PAGE, "allot"), ctrl.allotClear);
router.post("/:id/allot/own", csrfProtection, permit(PAGE, "allot"), ctrl.allotOwn);
router.post("/:id/allot/supplier", csrfProtection, permit(PAGE, "allot"), ctrl.allotSupplier);
router.post("/:id/dispatch", csrfProtection, permit(PAGE, "dispatch"), ctrl.dispatch);
router.get("/:id/confirmation", permit(PAGE, "notify"), ctrl.confirmationOptions);
router.post("/:id/confirmation", csrfProtection, permit(PAGE, "notify"), ctrl.sendConfirmation);
router.get("/:id/guest-details", permit(PAGE, "notify"), ctrl.detailsOptions);
router.post("/:id/guest-details", csrfProtection, permit(PAGE, "notify"), ctrl.sendDetails);
router.get("/:id/vehicle-details", permit(PAGE, "notify"), ctrl.vehicleOptions);
router.post("/:id/vehicle-details", csrfProtection, permit(PAGE, "notify"), ctrl.sendVehicle);
router.post("/:id/undispatch", csrfProtection, permit(PAGE, "dispatch"), ctrl.undispatch);
router.post("/:id/slip-received", csrfProtection, permit(PAGE, "dispatch"), ctrl.slipReceived);
router.post("/:id/unconfirm", csrfProtection, permit(PAGE, "confirm"), ctrl.unconfirm);
router.post("/:id/confirm", csrfProtection, permit(PAGE, "confirm"), ctrl.confirm);
router.get("/:id/guest-suggestions", permit(PAGE, "details"), ctrl.guestSuggestions);
router.post("/:id/guests", csrfProtection, permit(PAGE, "details"), ctrl.addGuest);
router.delete("/:id/guests/:guestId", csrfProtection, permit(PAGE, "details"), ctrl.removeGuest);
router.post("/:id/clone", csrfProtection, permit(PAGE, "clone"), ctrl.clone);
router.post("/:id/duty-slip", csrfProtection, permit(PAGE, "dutyslip"), ctrl.printDutySlip);
router.post("/:id/placard", csrfProtection, permit(PAGE, "placard"), ctrl.printPlacard);

module.exports = router;
