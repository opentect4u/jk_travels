const router = require("express").Router();
const ctrl = require("../controllers/audit.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");

// Any signed-in user's browser reports its clicks and opened screens; reading the trail needs audit.view, soft deleting a record audit.delete.
router.post("/events", authenticate, csrfProtection, ctrl.events);
router.get("/", authenticate, permit("audit", "view"), ctrl.list);
router.delete("/:id", authenticate, permit("audit", "delete"), csrfProtection, ctrl.remove);

module.exports = router;
