const router = require("express").Router();
const config = require("../config");
const ctrl = require("../controllers/supplier.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");
const addresses = require("../controllers/supplierAddress.controller");
const vehicles = require("../controllers/supplierVehicle.controller");
const drivers = require("../controllers/supplierDriver.controller");
const uploadSupplierAddressFiles = require("../middleware/uploadSupplierAddressFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and a role allowed to manage suppliers.
router.use(authenticate, requireScope, requireRole(...config.supplier.manageRoles));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/:id", ctrl.get);
// the supplier form also carries the supplier's one address (multipart: `addr_*` fields + the GST certificate); csrf first: reject before any file is written
router.post("/", csrfProtection, uploadSupplierAddressFiles, ctrl.create);
router.put("/:id", csrfProtection, uploadSupplierAddressFiles, ctrl.update);
router.get("/:id/address/file", addresses.file); // the GST certificate of the supplier's address

// vehicles of one supplier
router.get("/:id/vehicles", vehicles.list);
router.get("/:id/vehicles/form-options", vehicles.formOptions);
router.post("/:id/vehicles", csrfProtection, vehicles.create);
router.get("/:id/vehicles/:vehicleId", vehicles.get);
router.put("/:id/vehicles/:vehicleId", csrfProtection, vehicles.update);

// drivers of one supplier
router.get("/:id/drivers", drivers.list);
router.get("/:id/drivers/form-options", drivers.formOptions);
router.post("/:id/drivers", csrfProtection, drivers.create);
router.get("/:id/drivers/:driverId", drivers.get);
router.put("/:id/drivers/:driverId", csrfProtection, drivers.update);

module.exports = router;
