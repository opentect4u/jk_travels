const router = require("express").Router();
const config = require("../config");
const ctrl = require("../controllers/branch.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");
const uploadBranchFiles = require("../middleware/uploadBranchFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and a role allowed to manage branches.
router.use(authenticate, requireScope, requireRole(...config.branch.manageRoles));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/code-available", ctrl.codeAvailable);
router.get("/:id", ctrl.get);
router.get("/:id/files/:kind", ctrl.file);
router.post("/", csrfProtection, uploadBranchFiles, ctrl.create); // csrf first: reject before any file is written
router.put("/:id", csrfProtection, uploadBranchFiles, ctrl.update);

module.exports = router;
