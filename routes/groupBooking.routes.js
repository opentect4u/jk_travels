const router = require("express").Router();
const ctrl = require("../controllers/groupBooking.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadExcel = require("../middleware/uploadExcel");

// A valid session, a chosen scope and the permission of the screen (GET = view, POST = add).
// A valid session and a chosen scope; each route names its own permission (view / add / edit / cancel).
router.use(authenticate, requireScope);

const view = permit("group-bookings", "view");
const add = permit("group-bookings", "add");
const edit = permit("group-bookings", "edit");
const cancel = permit("group-bookings", "cancel");

router.get("/", view, ctrl.list);
router.get("/options", view, ctrl.options);
router.post("/", add, csrfProtection, ctrl.create);
router.get("/:id", view, ctrl.get);
router.put("/:id", edit, csrfProtection, ctrl.update);
router.get("/:id/template", view, ctrl.template);
router.post("/:id/preview", add, csrfProtection, uploadExcel, ctrl.preview);
router.post("/:id/upload", add, csrfProtection, ctrl.upload);
router.get("/:id/bookings", view, ctrl.bookings);
router.post("/:id/cancel", cancel, csrfProtection, ctrl.cancelBookings);
// send the group's bookings to a supplier: look at them / download them (view), assign them (needs the allot operation of the booking lists)
router.get("/:id/supplier-bookings", view, ctrl.supplierBookings);
router.get("/:id/supplier-excel", view, ctrl.supplierExcel);
router.post("/:id/allot-supplier", permit("upcoming-bookings", "allot"), csrfProtection, ctrl.allotSupplier);
router.post("/:id/add-bookings", edit, csrfProtection, ctrl.addBookings);
router.post("/:id/remove-bookings", edit, csrfProtection, ctrl.removeBookings);

module.exports = router;
