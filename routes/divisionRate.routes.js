const router = require("express").Router();
const config = require("../config");
const ctrl = require("../controllers/divisionRate.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");
const uploadDivisionRateFiles = require("../middleware/uploadDivisionRateFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and a role allowed to manage rate agreements.
router.use(authenticate, requireScope, requireRole(...config.divisionRate.manageRoles));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.post("/", csrfProtection, uploadDivisionRateFiles, ctrl.create); // csrf first: reject before any file is written
router.get("/division/:divisionId", ctrl.contracts);
router.get("/:id", ctrl.get);
router.get("/:id/card", ctrl.getCard);
router.put("/:id/card", csrfProtection, ctrl.saveCard);
router.put("/:id", csrfProtection, uploadDivisionRateFiles, ctrl.update);
router.get("/:id/file", ctrl.file);

router.get("/:id/rates", ctrl.listSets);
router.get("/:id/rates/form-options", ctrl.setOptions);
router.post("/:id/rates", csrfProtection, ctrl.createSet);
router.get("/:id/rates/:setId", ctrl.getSet);
router.put("/:id/rates/:setId", csrfProtection, ctrl.updateSet);

module.exports = router;
