const router = require("express").Router();
const ctrl = require("../controllers/bookingList.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");

// A valid session and a chosen scope; each route then names the operation of the "upcoming-bookings" page it needs.
const PAGE = "upcoming-bookings";
router.use(authenticate, requireScope);

router.get("/form-options", permit(PAGE, "view"), ctrl.formOptions);
router.get("/", permit(PAGE, "view"), ctrl.list);
router.get("/:id", permit(PAGE, "view"), ctrl.view);

router.put("/:id/labels", csrfProtection, permit(PAGE, "labels"), ctrl.setLabels);
router.put("/:id/remarks", csrfProtection, permit(PAGE, "remarks"), ctrl.setRemarks);
router.post("/:id/cancel", csrfProtection, permit(PAGE, "cancel"), ctrl.cancel);
router.post("/:id/guests", csrfProtection, permit(PAGE, "details"), ctrl.addGuest);
router.delete("/:id/guests/:guestId", csrfProtection, permit(PAGE, "details"), ctrl.removeGuest);
router.post("/:id/clone", csrfProtection, permit(PAGE, "clone"), ctrl.clone);
router.post("/:id/duty-slip", csrfProtection, permit(PAGE, "dutyslip"), ctrl.printDutySlip);
router.post("/:id/placard", csrfProtection, permit(PAGE, "placard"), ctrl.printPlacard);

module.exports = router;
