const router = require("express").Router();
const ctrl = require("../controllers/report.controller");
const authenticate = require("../middleware/authenticate");
const requireScope = require("../middleware/requireScope");

// A valid session and a chosen scope; each report checks its own group permission (reports-sales / reports-purchase / reports-operations, view or export).
router.use(authenticate, requireScope);

router.get("/", ctrl.catalog);
router.get("/:key/meta", ctrl.meta);
router.get("/:key/export", ctrl.exportReport);
router.get("/:key", ctrl.page);

module.exports = router;
