const router = require("express").Router();
const ctrl = require("../controllers/dashboard.controller");
const authenticate = require("../middleware/authenticate");
const requireScope = require("../middleware/requireScope");

// Every signed-in user with a chosen scope; the service shows each part only to those who may open the screen behind it.
router.use(authenticate, requireScope);
router.get("/", ctrl.overview);

module.exports = router;
