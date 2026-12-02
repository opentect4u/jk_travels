const router = require("express").Router();
const ctrl = require("../controllers/branch.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadBranchFiles = require("../middleware/uploadBranchFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and the permission of the screen (GET = view, POST = add, PUT = edit).
router.use(authenticate, requireScope, permit("companies"));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/code-available", ctrl.codeAvailable);
router.get("/:id", ctrl.get);
router.get("/:id/files/:kind", ctrl.file);
router.post("/", csrfProtection, uploadBranchFiles, ctrl.create); // csrf first: reject before any file is written
router.put("/:id", csrfProtection, uploadBranchFiles, ctrl.update);

module.exports = router;
