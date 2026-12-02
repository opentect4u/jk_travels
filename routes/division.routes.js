const router = require("express").Router();
const ctrl = require("../controllers/division.controller");
const authenticate = require("../middleware/authenticate");
const csrfProtection = require("../middleware/csrf");
const { permit } = require("../middleware/requirePermission");
const requireScope = require("../middleware/requireScope");
const addresses = require("../controllers/divisionAddress.controller");
const guestCtrl = require("../controllers/divisionGuest.controller");
const rateView = require("../controllers/divisionRateView.controller");
const uploadDivisionAddressFiles = require("../middleware/uploadDivisionAddressFiles");

// Everything here needs: a valid session, a chosen scope (Global / branch) and the permission of the screen (GET = view, POST = add, PUT = edit).
router.use(authenticate, requireScope, permit("divisions"));

router.get("/", ctrl.list);
router.get("/form-options", ctrl.formOptions);
router.get("/:id", ctrl.get);
router.post("/", csrfProtection, ctrl.create);
router.put("/:id", csrfProtection, ctrl.update);

// addresses (state / city / GST / PAN) of one division
router.get("/:id/addresses", addresses.list);
router.get("/:id/addresses/form-options", addresses.formOptions);
router.post("/:id/addresses", csrfProtection, uploadDivisionAddressFiles, addresses.create); // csrf first: reject before any file is written
router.get("/:id/addresses/:addressId", addresses.get);
router.put("/:id/addresses/:addressId", csrfProtection, uploadDivisionAddressFiles, addresses.update);
router.get("/:id/addresses/:addressId/file", addresses.file);
router.get("/:id/addresses/:addressId/pan-file", addresses.panFile);

// guests and billing guests of one division (listed and edited; they are created from bookings)
for (const [path, h] of [["guests", guestCtrl.guests], ["billing-guests", guestCtrl.billingGuests]]) {
  router.get(`/:id/${path}`, h.list);
  router.get(`/:id/${path}/:personId`, h.get);
  router.put(`/:id/${path}/:personId`, csrfProtection, h.update);
}

// "Car Rate Details View Agreement Wise": the agreements of one division with their rate sets and duty charts (read-only)
router.get("/:id/rate-view", rateView.agreements);
router.get("/:id/rate-view/:agreementId", rateView.agreement);

module.exports = router;
