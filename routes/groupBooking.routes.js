const router = require("express").Router();
const ctrl = require("../controllers/groupBooking.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadExcel = require("../middleware/uploadExcel");

// A valid session, a chosen scope and the permission of the screen (GET = view, POST = add).
router.use(authenticate, requireScope, permit("group-bookings"));

router.get("/", ctrl.list);
router.post("/", csrfProtection, ctrl.create);
router.get("/:id", ctrl.get);
router.get("/:id/template", ctrl.template);
router.post("/:id/preview", csrfProtection, uploadExcel, ctrl.preview);
router.post("/:id/upload", csrfProtection, ctrl.upload);

module.exports = router;
