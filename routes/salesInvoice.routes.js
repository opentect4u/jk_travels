const router = require("express").Router();
const ctrl = require("../controllers/salesInvoice.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");

// A valid session and a chosen scope; each route names the operation of the "sales-invoices" page it needs.
const PAGE = "sales-invoices";
router.use(authenticate, requireScope);

router.get("/options", permit(PAGE, "view"), ctrl.options);
router.get("/division/:id", permit(PAGE, "view"), ctrl.division);
router.get("/search", permit(PAGE, "view"), ctrl.search);
router.post("/preview", csrfProtection, permit(PAGE, "add"), ctrl.preview);
router.post("/", csrfProtection, permit(PAGE, "add"), ctrl.create);

module.exports = router;
