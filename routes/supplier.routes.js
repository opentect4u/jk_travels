const router = require("express").Router();
const ctrl = require("../controllers/supplier.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const addresses = require("../controllers/supplierAddress.controller");
const vehicles = require("../controllers/supplierVehicle.controller");
const drivers = require("../controllers/supplierDriver.controller");
const uploadSupplierAddressFiles = require("../middleware/uploadSupplierAddressFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and the permission of the screen it belongs to
// (suppliers, supplier-vehicles, supplier-drivers): GET = view, POST = add, PUT = edit.
router.use(authenticate, requireScope);

const supplier = permit("suppliers");
router.get("/", supplier, ctrl.list);
router.get("/form-options", supplier, ctrl.formOptions);
router.get("/:id", supplier, ctrl.get);
// the supplier form also carries the supplier's one address (multipart: `addr_*` fields + the GST certificate); csrf first: reject before any file is written
router.post("/", supplier, csrfProtection, uploadSupplierAddressFiles, ctrl.create);
router.put("/:id", supplier, csrfProtection, uploadSupplierAddressFiles, ctrl.update);
router.get("/:id/address/file", supplier, addresses.file); // the GST certificate of the supplier's address
router.get("/:id/address/pan-file", supplier, addresses.panFile); // the PAN card of the supplier's address

// vehicles of one supplier
const vehicle = permit("supplier-vehicles");
router.get("/:id/vehicles", vehicle, vehicles.list);
router.get("/:id/vehicles/form-options", vehicle, vehicles.formOptions);
router.post("/:id/vehicles", vehicle, csrfProtection, vehicles.create);
router.get("/:id/vehicles/:vehicleId", vehicle, vehicles.get);
router.put("/:id/vehicles/:vehicleId", vehicle, csrfProtection, vehicles.update);

// drivers of one supplier
const driver = permit("supplier-drivers");
router.get("/:id/drivers", driver, drivers.list);
router.get("/:id/drivers/form-options", driver, drivers.formOptions);
router.post("/:id/drivers", driver, csrfProtection, drivers.create);
router.get("/:id/drivers/:driverId", driver, drivers.get);
router.put("/:id/drivers/:driverId", driver, csrfProtection, drivers.update);

module.exports = router;
