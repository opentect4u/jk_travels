const router = require("express").Router();
const config = require("../config");
const ctrl = require("../controllers/employee.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");
const uploadEmployeeFiles = require("../middleware/uploadEmployeeFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and a role allowed to manage employees.
router.use(authenticate, requireScope, requireRole(...config.employee.manageRoles));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/:id", ctrl.get);
router.get("/:id/files/:kind", ctrl.file);
router.post("/", csrfProtection, uploadEmployeeFiles, ctrl.create); // csrf first: reject before any file is written
router.put("/:id", csrfProtection, uploadEmployeeFiles, ctrl.update);

module.exports = router;
