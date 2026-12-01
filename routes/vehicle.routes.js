const router = require("express").Router();
const config = require("../config");
const ctrl = require("../controllers/vehicle.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const requireRole = require("../middleware/requireRole");
const requireScope = require("../middleware/requireScope");
const uploadVehicleFiles = require("../middleware/uploadVehicleFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and a role allowed to manage vehicles.
router.use(authenticate, requireScope, requireRole(...config.vehicle.manageRoles));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/:id", ctrl.get);
router.get("/:id/files/:kind", ctrl.file);
router.get("/:id/documents", ctrl.documents);
router.get("/:id/documents/:docId/file", ctrl.documentFile);
router.post("/:id/documents", csrfProtection, uploadVehicleFiles, ctrl.addDocument);
router.delete("/:id/documents/:docId", csrfProtection, ctrl.removeDocument);
router.post("/", csrfProtection, uploadVehicleFiles, ctrl.create); // csrf first: reject before any file is written
router.put("/:id", csrfProtection, uploadVehicleFiles, ctrl.update);

module.exports = router;
