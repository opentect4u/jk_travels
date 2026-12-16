/**
 * Operations > Sales - Duties > Duty Slip Received: the bookings whose signed duty slip is back (td_booking_details.status 5) and that are not billed yet
 * (sales_bill_type 1). It reads through the booking list (same columns, filters, search and sorting) and adds the one action of this screen.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const List = require("../models/bookingList.model");
const Close = require("../models/salesDutyClose.model");
const BookingList = require("./bookingList.service");
const BookingService = require("./booking.service");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");

const U = config.upcomingBookings;
const D = config.salesDuties;
const { str, today, addDays } = BookingService;
const employeeOf = (req) => req.auth.user.employeeId ?? 0;

/** The frame to begin with: the last `defaultDays` days (the trips whose slips came back lately). */
const defaultFrame = () => { const to = today(); return { from: addDays(to, -(D.defaultDays - 1)), to }; };

async function list(req) {
  const stage = { unbilled: D.unbilledBillType, billed: D.billedBillType }[str(req.query.billing)] ?? D.receivedBillType;
  const types = str(req.query.billing) === "all" ? [D.receivedBillType, D.unbilledBillType, D.billedBillType] : stage;
  const d = defaultFrame();
  const query = { ...req.query, from: str(req.query.from) || d.from, to: str(req.query.to) || d.to };
  const page = await BookingList.listWith(req, query, { statuses: [U.slipReceivedStatus], salesBillType: types }, { sort: "date", dir: "desc" });
  const by = new Map((await Close.usageOf(page.rows.map((r) => r.id))).map((u) => [u.id, u]));
  const rows = page.rows.map((r) => {
    const u = by.get(r.id);
    return { ...r, usage: { days: u?.usageDay ?? 0, hr: u?.hr ?? 0, min: u?.min ?? 0, km: u?.km ?? 0, pv: u?.pv ?? 0, sv: u?.sv ?? 0, saved: u?.saved ?? false, billType: u?.billType ?? "", hasSlip: u?.hasSlip ?? false, hasFiles: u?.hasFiles ?? false, invoiceNo: u?.invoiceNo ?? null, invoiceId: u?.invoiceId ?? null } };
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

/** POST /:id/cancel-received : the duty slip was marked received by mistake: back to Dispatched. Only while not billed. */
async function cancelReceived(req, id) {
  const b = await List.findForWrite(id, BookingList.scopeOf(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  if (b.cancel !== "0" || b.status !== U.slipReceivedStatus || b.salesBillType !== D.receivedBillType) throw new AppError(409, "NOT_RECEIVED", "Only a booking with the duty slip received, and not billed yet, can be sent back.");
  await withTransaction(async (tx) => {
    await List.markDispatchedAgain(b.id, U.dispatchedStatus, tx);
    await Booking.insertActivity(b.id, U.activity.slipReceivedCancelled, employeeOf(req), tx);
  });
  return { id: b.id };
}

module.exports = { list, options, view, cancelReceived };
