/** /api/masters/:slug/...  one router for every simple master; the definition (masters/definitions.js) says what each one is. */
const router = require("express").Router();
const registry = require("../masters");
const ctrl = require("../controllers/master.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireScope = require("../middleware/requireScope");
const { permit } = require("../middleware/requirePermission");
const { AppError } = require("../utils/errors");

const masterRouter = require("express").Router({ mergeParams: true });

masterRouter.use(authenticate, requireScope, (req, res, next) => {
  const def = registry[req.params.slug];
  if (!def) throw new AppError(404, "NOT_FOUND", "Unknown master.");
  req.master = def;
  next();
}, (req, res, next) => permit(req.params.slug)(req, res, next)); // the page key of a master is its slug (states, cities, labels, ...): GET view, POST add, PUT edit

masterRouter.get("/", ctrl.list);
masterRouter.get("/form-options", ctrl.formOptions);
masterRouter.get("/:id", ctrl.get);
masterRouter.post("/", csrfProtection, ctrl.create);
masterRouter.put("/:id", csrfProtection, ctrl.update);

router.use("/:slug", masterRouter);
module.exports = router;
