/** /api/masters/:slug/...  one router for every simple master; the definition (masters/definitions.js) says what each one is. */
const router = require("express").Router();
const registry = require("../masters");
const ctrl = require("../controllers/master.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireScope = require("../middleware/requireScope");
const { AppError, forbidden } = require("../utils/errors");

const masterRouter = require("express").Router({ mergeParams: true });

masterRouter.use(authenticate, requireScope, (req, res, next) => {
  const def = registry[req.params.slug];
  if (!def) throw new AppError(404, "NOT_FOUND", "Unknown master.");
  if (!def.roles.includes(req.auth.user.role)) throw forbidden("FORBIDDEN", "You do not have permission to use this screen.");
  req.master = def;
  next();
});

masterRouter.get("/", ctrl.list);
masterRouter.get("/form-options", ctrl.formOptions);
masterRouter.get("/:id", ctrl.get);
masterRouter.post("/", csrfProtection, ctrl.create);
masterRouter.put("/:id", csrfProtection, ctrl.update);

router.use("/:slug", masterRouter);
module.exports = router;
