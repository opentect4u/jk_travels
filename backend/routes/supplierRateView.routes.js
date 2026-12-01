const router = require("express").Router();
const config = require("../config");
const ctrl = require("../controllers/supplierRateView.controller");
const authenticate = require("../middleware/authenticate");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");

// Read-only: a valid session, a chosen scope and a role allowed to see supplier rates.
router.use(authenticate, requireScope, requireRole(...config.supplierRate.manageRoles));

router.get("/lookup", ctrl.lookup);
router.get("/card", ctrl.card);
router.get("/sets", ctrl.sets);
router.get("/sets/filters", ctrl.setFilters);

module.exports = router;
