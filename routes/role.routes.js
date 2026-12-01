const router = require("express").Router();
const ctrl = require("../controllers/role.controller");
const authenticate = require("../middleware/authenticate");

router.get("/", authenticate, ctrl.list);

module.exports = router;
