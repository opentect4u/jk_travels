const router = require("express").Router();
const ctrl = require("../controllers/user.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");

// User management: the screen needs users.view, lock / unlock users.lock, reset password users.reset. A user without the Superadmin role
// only sees and manages people of a LOWER rank inside the branch they are working in. Editing permissions is for the Superadmin alone.
router.use(authenticate, requireScope);

router.get("/", permit("users", "view"), ctrl.list);
router.get("/form-options", permit("users", "view"), ctrl.formOptions);
router.post("/:id/lock", permit("users", "lock"), csrfProtection, ctrl.lock);
router.post("/:id/unlock", permit("users", "lock"), csrfProtection, ctrl.unlock);
router.post("/:id/reset-password", permit("users", "reset"), csrfProtection, ctrl.resetPassword);
router.get("/:id/permissions", requireRole("SUPERADMIN"), ctrl.getPermissions);
router.put("/:id/permissions", requireRole("SUPERADMIN"), csrfProtection, ctrl.setPermissions);

module.exports = router;
