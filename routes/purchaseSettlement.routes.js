const router = require("express").Router();
const ctrl = require("../controllers/purchaseSettlement.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");

// A valid session and a chosen scope; each route names the operation of the "purchase-settlements" page it needs.
const PAGE = "purchase-settlements";
router.use(authenticate, requireScope);

router.get("/", permit(PAGE, "view"), ctrl.list);
router.get("/options", permit(PAGE, "view"), ctrl.options);
router.get("/candidates", permit(PAGE, "view"), ctrl.candidates);
router.get("/:id", permit(PAGE, "view"), ctrl.view);
router.get("/:id/activity", permit(PAGE, "view"), ctrl.activity);
router.get("/:id/pdf", permit(PAGE, "view"), ctrl.pdf);
router.get("/:id/email", permit(PAGE, "email"), ctrl.emailDefaults);
router.post("/:id/email", csrfProtection, permit(PAGE, "email"), ctrl.email);
router.post("/", csrfProtection, permit(PAGE, "add"), ctrl.create);
router.post("/:id/cancel", csrfProtection, permit(PAGE, "cancel"), ctrl.cancel);

module.exports = router;
