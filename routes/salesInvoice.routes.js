const router = require("express").Router();
const ctrl = require("../controllers/salesInvoice.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadFiles = require("../middleware/uploadSalesInvoiceFiles");

// A valid session and a chosen scope; each route names the operation of the "sales-invoices" page it needs.
const PAGE = "sales-invoices";
router.use(authenticate, requireScope);

router.get("/", permit(PAGE, "view"), ctrl.list);
router.get("/export", permit(PAGE, "view"), ctrl.exportList); // before "/:id"
router.get("/options", permit(PAGE, "view"), ctrl.options);
router.get("/division/:id", permit(PAGE, "view"), ctrl.division);
router.get("/search", permit(PAGE, "view"), ctrl.search);
router.get("/:id", permit(PAGE, "view"), ctrl.view);
router.get("/:id/activity", permit(PAGE, "view"), ctrl.activity);
router.get("/:id/track", permit(PAGE, "view"), ctrl.track);
router.post("/:id/dispatch", csrfProtection, permit(PAGE, "dispatch"), ctrl.dispatch);
router.post("/:id/track", csrfProtection, permit(PAGE, "dispatch"), ctrl.trackUpdate);
router.get("/:id/pdf", permit(PAGE, "view"), ctrl.pdf);
router.get("/:id/email", permit(PAGE, "email"), ctrl.emailDefaults);
router.post("/:id/email", csrfProtection, permit(PAGE, "email"), ctrl.email);
router.get("/:id/edit", permit(PAGE, "edit"), ctrl.editData);
router.post("/:id/edit-preview", csrfProtection, permit(PAGE, "edit"), ctrl.previewEdit);
router.post("/:id/update", csrfProtection, permit(PAGE, "edit"), ctrl.update);
router.get("/:id/attachments", permit(PAGE, "view"), ctrl.attachments);
router.get("/:id/attachments/:aid/file", permit(PAGE, "view"), ctrl.attachmentFile);
router.post("/:id/attachments", permit(PAGE, "attach"), csrfProtection, uploadFiles, ctrl.attach);
router.post("/:id/attachments/:aid/remove", csrfProtection, permit(PAGE, "attach"), ctrl.detach);
router.post("/preview", csrfProtection, permit(PAGE, "add"), ctrl.preview);
router.post("/:id/cancel", csrfProtection, permit(PAGE, "cancel"), ctrl.cancel);
router.post("/", csrfProtection, permit(PAGE, "add"), ctrl.create);

module.exports = router;
