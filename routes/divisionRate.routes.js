const router = require("express").Router();
const ctrl = require("../controllers/divisionRate.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadDivisionRateFiles = require("../middleware/uploadDivisionRateFiles");
const uploadDivisionRateDocuments = require("../middleware/uploadDivisionRateDocuments");

// Everything here needs: a valid session, a chosen scope (Global / branch) and the permission of the screen (GET = view, POST = add, PUT = edit).
router.use(authenticate, requireScope, permit("division-rates"));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.post("/", csrfProtection, uploadDivisionRateFiles, ctrl.create); // csrf first: reject before any file is written
router.get("/division/:divisionId", ctrl.contracts);
router.get("/:id", ctrl.get);
router.get("/:id/card", ctrl.getCard);
router.put("/:id/card", csrfProtection, ctrl.saveCard);
router.put("/:id", csrfProtection, uploadDivisionRateFiles, ctrl.update);
router.get("/:id/file", ctrl.file);

// supporting documents of a contract (several per contract) and the printable rate chart
router.get("/:id/documents", ctrl.documents);
router.post("/:id/documents", csrfProtection, uploadDivisionRateDocuments, ctrl.addDocument); // csrf first: reject before any file is written
router.put("/:id/documents/:docId/remove", csrfProtection, ctrl.removeDocument); // PUT = "edit": removing a document is a change to the contract
router.get("/:id/documents/:docId/file", ctrl.documentFile);

// copy the rates of another customer / division into this contract (PUT = "edit": it changes this contract)
router.get("/:id/copy-sources", ctrl.copySources);
router.put("/:id/copy", csrfProtection, ctrl.copyRates);
router.get("/:id/print", ctrl.printData);

router.get("/:id/rates", ctrl.listSets);
router.get("/:id/rates/form-options", ctrl.setOptions);
router.post("/:id/rates", csrfProtection, ctrl.createSet);
router.get("/:id/rates/:setId", ctrl.getSet);
router.put("/:id/rates/:setId", csrfProtection, ctrl.updateSet);

module.exports = router;
