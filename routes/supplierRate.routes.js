const router = require("express").Router();
const ctrl = require("../controllers/supplierRate.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadSupplierRateFiles = require("../middleware/uploadSupplierRateFiles");
const uploadSupplierRateDocuments = require("../middleware/uploadSupplierRateDocuments");

// Everything here needs: a valid session, a chosen scope (Global / branch) and the permission of the screen (GET = view, POST = add, PUT = edit).
router.use(authenticate, requireScope, permit("supplier-rates"));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.post("/", csrfProtection, uploadSupplierRateFiles, ctrl.create); // csrf first: reject before any file is written
router.get("/supplier/:supplierId", ctrl.contracts);
router.get("/:id", ctrl.get);
router.get("/:id/card", ctrl.getCard);
router.put("/:id/card", csrfProtection, ctrl.saveCard);
router.put("/:id", csrfProtection, uploadSupplierRateFiles, ctrl.update);
router.get("/:id/file", ctrl.file);

// supporting documents of a contract (several per contract) and the printable rate chart
router.get("/:id/documents", ctrl.documents);
router.post("/:id/documents", csrfProtection, uploadSupplierRateDocuments, ctrl.addDocument); // csrf first: reject before any file is written
router.put("/:id/documents/:docId/remove", csrfProtection, ctrl.removeDocument); // PUT = "edit": removing a document is a change to the contract
router.get("/:id/documents/:docId/file", ctrl.documentFile);
router.get("/:id/print", ctrl.printData);

// copy the rates of another supplier into this contract (PUT = "edit": it changes this contract)
router.get("/:id/copy-sources", ctrl.copySources);
router.put("/:id/copy", csrfProtection, ctrl.copyRates);

router.get("/:id/rates", ctrl.listSets);
router.get("/:id/rates/form-options", ctrl.setOptions);
router.post("/:id/rates", csrfProtection, ctrl.createSet);
router.get("/:id/rates/:setId", ctrl.getSet);
router.put("/:id/rates/:setId", csrfProtection, ctrl.updateSet);

module.exports = router;
