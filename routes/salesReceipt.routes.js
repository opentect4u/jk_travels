const router = require("express").Router();
const ctrl = require("../controllers/salesReceipt.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadFiles = require("../middleware/uploadSalesReceiptFiles");

// A valid session and a chosen scope; each route names the operation of the "sales-receipts" page it needs.
const PAGE = "sales-receipts";
router.use(authenticate, requireScope);

router.get("/", permit(PAGE, "view"), ctrl.list);
router.get("/options", permit(PAGE, "view"), ctrl.options);
router.get("/:id", permit(PAGE, "view"), ctrl.view);
router.get("/:id/activity", permit(PAGE, "view"), ctrl.activity);
router.get("/:id/file", permit(PAGE, "view"), ctrl.file);
router.get("/:id/pdf", permit(PAGE, "view"), ctrl.pdf);
router.get("/:id/email", permit(PAGE, "email"), ctrl.emailDefaults);
router.post("/:id/email", permit(PAGE, "email"), csrfProtection, ctrl.email);
router.post("/", permit(PAGE, "add"), csrfProtection, uploadFiles, ctrl.create);
router.post("/:id/edit", permit(PAGE, "edit"), csrfProtection, uploadFiles, ctrl.update);
router.post("/:id/cancel", permit(PAGE, "cancel"), csrfProtection, ctrl.cancel);

module.exports = router;
