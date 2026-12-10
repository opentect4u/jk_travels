const router = require("express").Router();
const ctrl = require("../controllers/booking.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const uploadBookingDocuments = require("../middleware/uploadBookingDocuments");

// A valid session, a chosen scope and the permission of the screen (GET = view, POST = add).
router.use(authenticate, requireScope, permit("bookings"));

router.get("/form-options", ctrl.formOptions);
router.get("/rate-options", ctrl.rateOptions);
router.get("/price", ctrl.price);
router.get("/people", ctrl.people);
router.get("/guests", ctrl.guests);
router.get("/guest-addresses", ctrl.guestAddresses);
router.get("/phone-check", ctrl.phoneCheck);
router.post("/duplicate-check", csrfProtection, ctrl.duplicateCheck);
router.post("/", csrfProtection, ctrl.create);

router.get("/:id/documents", ctrl.documents);
router.post("/:id/documents", csrfProtection, uploadBookingDocuments, ctrl.addDocument); // csrf first: reject before any file is written
router.get("/:id/documents/:docId/file", ctrl.documentFile);

module.exports = router;
