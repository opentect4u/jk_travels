const router = require("express").Router();
const ctrl = require("../controllers/employee.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadEmployeeFiles = require("../middleware/uploadEmployeeFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and the permission of the screen (GET = view, POST = add, PUT = edit).
router.use(authenticate, requireScope, permit("employees"));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/:id", ctrl.get);
router.get("/:id/files/:kind", ctrl.file);
router.post("/", csrfProtection, uploadEmployeeFiles, ctrl.create); // csrf first: reject before any file is written
router.put("/:id", csrfProtection, uploadEmployeeFiles, ctrl.update);

module.exports = router;
