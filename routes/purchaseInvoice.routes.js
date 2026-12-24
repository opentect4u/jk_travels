const router = require("express").Router();
const ctrl = require("../controllers/purchaseInvoice.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadFiles = require("../middleware/uploadPurchaseInvoiceFiles");

// A valid session and a chosen scope; each route names the operation of the "purchase-invoices" page it needs.
const PAGE = "purchase-invoices";
router.use(authenticate, requireScope);

router.get("/", permit(PAGE, "view"), ctrl.list);
router.get("/options", permit(PAGE, "view"), ctrl.options);
router.get("/supplier/:id/cities", permit(PAGE, "view"), ctrl.cities);
router.get("/search", permit(PAGE, "view"), ctrl.search);
router.get("/:id", permit(PAGE, "view"), ctrl.view);
router.get("/:id/activity", permit(PAGE, "view"), ctrl.activity);
router.get("/:id/pdf", permit(PAGE, "view"), ctrl.pdf);
router.get("/:id/email", permit(PAGE, "email"), ctrl.emailDefaults);
router.post("/:id/email", csrfProtection, permit(PAGE, "email"), ctrl.email);
router.get("/:id/file", permit(PAGE, "view"), ctrl.file);
router.post("/:id/cancel", csrfProtection, permit(PAGE, "cancel"), ctrl.cancel);
router.post("/preview", csrfProtection, permit(PAGE, "add"), ctrl.preview);
router.post("/", permit(PAGE, "add"), csrfProtection, uploadFiles, ctrl.create);

module.exports = router;
