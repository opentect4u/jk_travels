/**
 * Dashboard: GET /api/dashboard returns, in one call, every figure the signed-in user may see in their branch scope.
 * A section is computed only for a user who may open the screen it leads to (Superadmin: everything); the others come back as null,
 * so a role sees exactly its own work. A section that fails is left out (null) and logged, the rest of the screen still loads.
 */
const config = require("../config");
const Dash = require("../models/dashboard.model");
const BookingList = require("./bookingList.service");
const { can } = require("../middleware/requirePermission");
const { scopeFilter } = require("../utils/scope");
const { today, addDays } = require("./booking.service");

const O = config.dashboard;
const U = config.upcomingBookings;

/** Bound parameters of one query, with the user's branch scope. */
class Params {
  constructor(req) { this.req = req; this.list = []; }
  p(v) { this.list.push(v); return `$${this.list.length}`; }
  scope(column) { const s = scopeFilter(this.req, column, { firstParam: this.list.length + 1 }); this.list.push(...s.params); return s.sql; }
}

/** Keeps the keys of `o` the user may see (`rules` = key -> allowed; a key without a rule is kept). */
const pick = (o, rules) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => rules[k] !== false)) : null);

async function overview(req) {
  const may = (page, op = "view") => can(req.auth, page, op);
  const d = today();
  const global = req.auth.scope.mode === config.scope.GLOBAL;
  const q = () => new Params(req);
  const safe = (name, on, fn) => (on ? fn().catch((e) => { console.error(`[dashboard] ${name}: ${e.message}`); return null; }) : Promise.resolve(null));

  const ops = may("upcoming-bookings");
  const sDuty = may("sales-duty-slips"), pDuty = may("purchase-duty-slips");
  const sInv = may("sales-invoices"), pInv = may("purchase-invoices");
  const sRec = may("sales-receipts") || may("sales-settlements"), pPay = may("purchase-payments") || may("purchase-settlements");
  const sales = sInv || may("reports-sales"), purchase = pInv || may("reports-purchase");
  const fleetOk = may("vehicles") || may("drivers") || ops;
  const docsOk = may("vehicles") || may("drivers") || may("reports-operations");
  const bookedTab = U.tabs.find((t) => t.value === "booked")?.range ?? { fromMonths: -4, toMonths: 1 };

  const [pipe, cancelled, recv, pay, docs, fleet, trend, money, top, branches, activity, locked, trips] = await Promise.all([
    safe("pipeline", ops || sDuty || pDuty || sInv || pInv, () => Dash.pipeline(q(), d, bookedTab, O)),
    safe("cancelled", ops, () => Dash.cancelledToday(q(), d)),
    safe("receivables", sales || sRec, () => Dash.receivables(q(), d, O.overdueInvoiceDays)),
    safe("payables", purchase || pPay, () => Dash.payables(q(), d)),
    safe("documents", docsOk, () => Dash.documents(q(), d, O.expiryWarnDays)),
    safe("fleet", fleetOk, () => Dash.fleet(q(), d)),
    safe("bookingTrend", ops || may("reports-operations"), () => Dash.bookingTrend(q(), addDays(d, -O.trendPastDays), addDays(d, O.trendAheadDays))),
    safe("moneyTrend", sales || purchase, () => Dash.moneyTrend(q(), d, O.salesMonths, sales, purchase)),
    safe("topCustomers", ops || may("reports-operations"), () => Dash.topCustomers(q(), d, O.topCustomers)),
    safe("branches", global && (ops || sales), () => Dash.branches(q(), d, O.overdueInvoiceDays)),
    safe("activity", may("audit"), () => Dash.activity(q(), O.activityTypes, O.activityHideUpdateModules, O.activityHidePathEnds, O.activityRows)),
    safe("lockedUsers", may("users", "lock"), () => Dash.lockedUsers(q())),
    safe("todayTrips", ops, () => BookingList.listWith(req, { from: d, to: d, pageSize: String(O.todayTrips) }, { statuses: ["2", "3", "4"] })),
  ]);

  const opsKeys = ["booked", "bookedSoon", "bookedPast", "allotted", "allottedDue", "dispatched", "slipLate", "startToday", "startTomorrow", "onRoad"];
  const pipeline = pick(pipe, {
    ...Object.fromEntries(opsKeys.map((k) => [k, ops])),
    salesToClose: sDuty, salesToBill: sDuty || sInv, salesToBillValue: sDuty || sInv,
    purchaseToClose: pDuty, purchaseToBill: pDuty || pInv, purchaseToBillValue: pDuty || pInv,
  });
  if (pipeline && cancelled) pipeline.cancelledToday = cancelled.n;

  const receivables = pick(recv, { monthInvoiced: sales, monthInvoices: sales, unpaid: sales, balance: sales, overdue: sales, overdueBalance: sales, monthReceived: sales || sRec, receiptsToSettle: sRec });
  const payables = pick(pay, { monthInvoiced: purchase, monthInvoices: purchase, unpaid: purchase, balance: purchase, monthPaid: purchase || pPay, paymentsToSettle: pPay });

  return {
    today: d,
    scope: { mode: req.auth.scope.mode, branchName: req.auth.scope.branchName ?? null },
    refreshSeconds: O.refreshSeconds,
    settings: { overdueInvoiceDays: O.overdueInvoiceDays, slipOverdueDays: O.slipOverdueDays, expiryWarnDays: O.expiryWarnDays },
    pipeline, receivables, payables, documents: docs, fleet,
    bookingTrend: trend, moneyTrend: money ? { sales, purchase, months: money } : null, topCustomers: top,
    branches, activity, lockedUsers: locked ? locked.n : null,
    todayTrips: trips ? {
      total: trips.total,
      rows: trips.rows.map((r) => ({
        id: r.id, bookingNo: r.bookingNo, status: r.status, alert: r.alert, reportingTime: r.reportingTime, dispatchAt: r.dispatchAt, customer: r.customer, guestName: r.guestName, guestCount: r.guestCount,
        city: r.city, vehicleType: r.allotVehicleType || r.vehicleType, duty: r.duty, carNo: r.carNo, driverName: r.driverName, supplier: r.supplier, branch: global ? r.branch : null,
      })),
    } : null,
  };
}

module.exports = { overview };
