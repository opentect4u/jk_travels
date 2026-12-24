/**
 * Operations > Purchase - Duties: the bookings on a supplier's car whose signed duty slip is back (td_booking_details.status 5), by stage of the purchase side
 * (purchase_bill_type 1 received, 2 unbilled = closed, 3 billed). It reads through the booking list (same columns, filters, search and sorting).
 */
const config = require("../config");
const Close = require("../models/purchaseDutyClose.model");
const BookingList = require("./bookingList.service");
const BookingService = require("./booking.service");

const U = config.upcomingBookings;
const D = config.purchaseDuties;
const { str, today, addDays } = BookingService;

/** The frame to begin with: the last `defaultDays` days. */
const defaultFrame = () => { const to = today(); return { from: addDays(to, -(D.defaultDays - 1)), to }; };

/** `billing` = unbilled | billed | all (nothing = received). */
async function list(req) {
  const d = defaultFrame();
  const query = { ...req.query, from: str(req.query.from) || d.from, to: str(req.query.to) || d.to };
  const stage = { unbilled: D.unbilledBillType, billed: D.billedBillType }[str(req.query.billing)] ?? D.receivedBillType;
  const types = str(req.query.billing) === "all" ? [D.receivedBillType, D.unbilledBillType, D.billedBillType] : stage;
  const page = await BookingList.listWith(req, query, { statuses: [U.slipReceivedStatus], purchaseBillType: types, carType: D.supplierCarType }, { sort: "date", dir: "desc" });
  const by = new Map((await Close.usageOf(page.rows.map((r) => r.id))).map((u) => [u.id, u]));
  const rows = page.rows.map((r) => {
    const u = by.get(r.id);
    return { ...r, usage: { days: u?.usageDay ?? 0, hr: u?.hr ?? 0, min: u?.min ?? 0, km: u?.km ?? 0, pv: u?.pv ?? 0, sv: u?.sv ?? 0, saved: u?.saved ?? false, billType: u?.billType ?? "", hasSlip: u?.hasSlip ?? false, hasFiles: u?.hasFiles ?? false, startAt: u?.slipStartDate ? `${u.slipStartDate} ${u.slipStartTime ?? ""}`.trim() : null, endAt: u?.slipEndDate ? `${u.slipEndDate} ${u.slipEndTime ?? ""}`.trim() : null } };
  });
  return { ...page, rows };
}

/** The dropdown data of the filters, with this screen's own default frame. */
async function options(req) {
  const o = await BookingList.formOptions(req);
  return { ...o, ...defaultFrame() };
}

/** The booking, read only (same as the booking list's View). */
const view = (req, id) => BookingList.view(req, id);

module.exports = { list, options, view };
