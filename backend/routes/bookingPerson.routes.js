const router = require("express").Router();
const config = require("../config");
const ctrl = require("../controllers/bookingPerson.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");

// Everything here needs: a valid session, a chosen scope (Global / branch) and a role allowed to manage booking persons.
router.use(authenticate, requireScope, requireRole(...config.bookingPerson.manageRoles));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/:id", ctrl.get);
router.post("/", csrfProtection, ctrl.create);
router.put("/:id", csrfProtection, ctrl.update);

module.exports = router;
