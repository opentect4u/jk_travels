const router = require("express").Router();
const ctrl = require("../controllers/salesDuty.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadFiles = require("../middleware/uploadSalesDutyFiles");

// A valid session and a chosen scope; each route names the operation of the "sales-duties" page it needs.
const PAGE = "sales-duty-slips";
router.use(authenticate, requireScope);

router.get("/options", permit(PAGE, "view"), ctrl.options);
router.get("/guest-names", permit(PAGE, "view"), ctrl.guestNames);
router.get("/", permit(PAGE, "view"), ctrl.list);
router.get("/:id", permit(PAGE, "view"), ctrl.view);
router.get("/:id/files", permit(PAGE, "view"), ctrl.files);
router.get("/:id/file/:kind", permit(PAGE, "view"), ctrl.file);
router.get("/:id/slip", permit(PAGE, "view"), ctrl.slip);
router.post("/:id/remove-unbilled", csrfProtection, permit(PAGE, "edit"), ctrl.reopen);
router.get("/:id/close", permit(PAGE, "edit"), ctrl.closeForm);
router.post("/:id/close/price", csrfProtection, permit(PAGE, "edit"), ctrl.closePrice);
router.post("/:id/close", permit(PAGE, "edit"), csrfProtection, uploadFiles, ctrl.close);
router.get("/:id/edit", permit(PAGE, "edit"), ctrl.editForm);
router.post("/:id/edit/price", csrfProtection, permit(PAGE, "edit"), ctrl.editPrice);
router.post("/:id/edit", permit(PAGE, "edit"), csrfProtection, uploadFiles, ctrl.edit);
router.post("/:id/cancel-received", csrfProtection, permit(PAGE, "cancel"), ctrl.cancelReceived);

module.exports = router;
