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

router.get("/options", permit(PAGE, "view"), ctrl.options);
router.get("/supplier/:id/cities", permit(PAGE, "view"), ctrl.cities);
router.get("/search", permit(PAGE, "view"), ctrl.search);
router.get("/:id/file", permit(PAGE, "view"), ctrl.file);
router.post("/", permit(PAGE, "add"), csrfProtection, uploadFiles, ctrl.create);

module.exports = router;
