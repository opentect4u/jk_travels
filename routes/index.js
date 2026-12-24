const router = require("express").Router();

router.get("/health", (req, res) => res.json({ success: true, data: { status: "ok" } }));
router.use("/auth", require("./auth.routes"));
router.use("/roles", require("./role.routes"));
router.use("/users", require("./user.routes"));
router.use("/branches", require("./branch.routes"));
router.use("/employees", require("./employee.routes"));
router.use("/drivers", require("./driver.routes"));
router.use("/customers", require("./customer.routes"));
router.use("/divisions", require("./division.routes"));
router.use("/division-rates", require("./divisionRate.routes"));
router.use("/booking-persons", require("./bookingPerson.routes"));
router.use("/suppliers", require("./supplier.routes"));
router.use("/supplier-rates", require("./supplierRate.routes"));
router.use("/supplier-rate-view", require("./supplierRateView.routes"));
router.use("/vehicles", require("./vehicle.routes"));
router.use("/masters", require("./master.routes"));
router.use("/audit", require("./audit.routes"));
router.use("/bookings", require("./booking.routes"));
router.use("/booking-list", require("./bookingList.routes"));
router.use("/group-bookings", require("./groupBooking.routes"));
router.use("/sales-duties", require("./salesDuty.routes"));
router.use("/purchase-duties", require("./purchaseDuty.routes"));
router.use("/sales-invoices", require("./salesInvoice.routes"));
router.use("/sales-receipts", require("./salesReceipt.routes"));
router.use("/sales-settlements", require("./salesSettlement.routes"));
router.use("/purchase-invoices", require("./purchaseInvoice.routes"));
router.use("/purchase-payments", require("./purchasePayment.routes"));
router.use("/reports", require("./report.routes"));
router.use("/dashboard", require("./dashboard.routes"));
router.use("/purchase-settlements", require("./purchaseSettlement.routes"));
// next modules plug in here

module.exports = router;
