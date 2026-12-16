/**
 * Operations > Purchase - Invoice > Add Purchase Invoice: the supplier's bill for closed (unbilled) purchase duties.
 *   GET  /purchase-invoices/options                  suppliers, today, limits
 *   GET  /purchase-invoices/supplier/:id/cities      the cities the supplier has an address for (with its GST / TDS settings)
 *   GET  /purchase-invoices/search?supplierId&cityId the supplier's address for the city + its closed, unbilled duties
 *   POST /purchase-invoices                          (multipart) the duties ticked are checked again and saved; they become "billed"
 *   GET  /purchase-invoices/:id/file                 the supplier's bill file
 * The money is worked out on the server from the duties' purchase value (utils/purchaseInvoiceCalc.js); the screen only sends which duties and the discount.
 */
const config = require("../config");
const Booking = require("../models/booking.model");
const Inv = require("../models/purchaseInvoice.model");
const BookingService = require("./booking.service");
const { stores } = require("../middleware/uploadPurchaseInvoiceFiles");
const { withTransaction } = require("../models/MasterModule");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");
const { price, invoiceNumber, round2 } = require("../utils/purchaseInvoiceCalc");
const { financialYear } = require("../utils/invoiceCalc");

const C = config.purchaseInvoices;
const D = config.purchaseDuties;
const U = config.upcomingBookings;
const { str, posInt, fieldsError, isRealDate, today } = BookingService;
const bookingScope = (req) => scopeFilter(req, "bd.company_details_id");
const supplierScope = (req) => scopeFilter(req, "v.company_details_id");
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const cfgOf = { slipReceivedStatus: U.slipReceivedStatus, unbilled: D.unbilledBillType, supplierCarType: D.supplierCarType };

async function options(req) {
  return { suppliers: await Inv.suppliers(supplierScope(req)), today: today(), limits: { maxRows: C.maxRows, maxBookings: C.maxBookings, maxAmount: C.maxAmount, supplierInvoiceNo: C.maxLength.supplierInvoiceNo }, homeStateCode: C.homeStateCode };
}

async function mySupplier(req, supplierId, tx) {
  const s = await Inv.supplierById(supplierId, supplierScope(req), tx);
  if (!s) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  return s;
}

async function cities(req, supplierId) {
  await mySupplier(req, supplierId);
  return { cities: await Inv.citiesOf(supplierId) };
}

/** supplierId + cityId from a query / body; errors per field. */
function readSupplierCity(q) {
  const e = {}, v = { supplierId: posInt(q.supplierId), cityId: posInt(q.cityId) };
  if (!v.supplierId) e.supplierId = "Choose the supplier.";
  if (!v.cityId) e.cityId = "Choose the city.";
  if (Object.keys(e).length) throw fieldsError(e);
  return v;
}

async function addressFor(supplierId, cityId, tx) {
  const a = await Inv.addressOf(supplierId, cityId, tx);
  if (!a) throw fieldsError({ cityId: "This supplier has no active address for this city." });
  return a;
}

async function search(req) {
  const f = readSupplierCity(req.query);
  await mySupplier(req, f.supplierId);
  const address = await addressFor(f.supplierId, f.cityId);
  const rows = await Inv.eligible(bookingScope(req), f, cfgOf, { limit: C.maxRows + 1 });
  const capped = rows.length > C.maxRows;
  return { address, rows: (capped ? rows.slice(0, C.maxRows) : rows).map(({ total_rows, ...r }) => r), capped, max: C.maxRows };
}

const dropUpload = (req) => stores.attachment.removeFiles(req.files?.attachment?.[0]?.filename);

/** The supplier's bill number / date / file typed on the screen. */
async function readBill(req, supplierId) {
  const b = req.body ?? {}, e = {};
  const no = str(b.supplierInvoiceNo), date = str(b.supplierInvoiceDate);
  if (no.length > C.maxLength.supplierInvoiceNo) e.supplierInvoiceNo = `At most ${C.maxLength.supplierInvoiceNo} characters.`;
  if (date && !isRealDate(date)) e.supplierInvoiceDate = "Enter a valid date.";
  else if (date && date > today()) e.supplierInvoiceDate = "The supplier invoice date cannot be in the future.";
  if (no && !e.supplierInvoiceNo && (await Inv.supplierInvoiceUsed(supplierId, no))) e.supplierInvoiceNo = "This supplier invoice number is already entered for this supplier.";
  const f = req.files?.attachment?.[0];
  if (f && !(await stores.attachment.hasValidSignature(f.filename))) e.attachment = "This file is not a valid PDF / image.";
  if (Object.keys(e).length) throw fieldsError(e);
  return { no, date: date || null, file: f?.filename ?? "" };
}

/** The discount typed (rupees, at most 2 decimals, 0 when empty). */
function readDiscount(raw) {
  const v = raw === undefined || raw === null || str(raw) === "" ? 0 : Number(raw);
  if (!Number.isFinite(v) || v < 0 || v > C.maxAmount || Math.round(v * 100) / 100 !== v) throw fieldsError({ discount: `Enter an amount from 0 to ${C.maxAmount} (at most 2 decimals).` });
  return v;
}

function readBookingIds(raw) {
  let list = raw;
  if (typeof raw === "string") { try { list = JSON.parse(raw); } catch { list = raw.split(","); } }
  const ids = [...new Set((Array.isArray(list) ? list : [list]).map(posInt).filter(Boolean))];
  if (!ids.length) throw fieldsError({ bookings: "Tick at least one duty." });
  if (ids.length > C.maxBookings) throw fieldsError({ bookings: `An invoice can have at most ${C.maxBookings} duties.` });
  return ids;
}

async function create(req) {
  try {
    const body = req.body ?? {};
    const f = readSupplierCity(body);
    const supplier = await mySupplier(req, f.supplierId);
    const address = await addressFor(f.supplierId, f.cityId);
    const ids = readBookingIds(body.bookingIds);
    const discount = readDiscount(body.discount);
    const bill = await readBill(req, f.supplierId);

    return await withTransaction(async (tx) => {
      // a second look under lock: the same duties must still be unbilled and be this supplier's / city's
      await Inv.lockBookings(ids, tx);
      const found = await Inv.eligible(bookingScope(req), f, cfgOf, { ids, tx });
      if (found.length !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the ticked duties can no longer be invoiced (already billed, changed or outside your branch). Search again.");
      const gross = round2(found.reduce((t, b) => t + b.total, 0));
      const r = price({ gross, discount, gstApplicable: address.gstApplicable, gstPer: address.gstPer, tdsApplicable: address.tdsApplicable, tdsPer: address.tdsPer, stateCode: address.stateCode, homeStateCode: C.homeStateCode });
      if (r.error) throw fieldsError({ discount: r.error });
      const T = r.totals;
      if (T.invoiceTotal > C.maxAmount * 10) throw fieldsError({ bookings: "The invoice value is too large." });

      const invoiceDate = today();
      const fy = financialYear(invoiceDate);
      await Inv.lockNumbers(tx);
      const seq = (await Inv.lastSequence(fy, tx)) + 1;
      const invoiceNo = invoiceNumber(C.prefix, fy, seq, C.numberDigits);
      const invoiceId = await Inv.insertInvoice({
        company_details_id: supplier.branchId, financial_year: fy, invoice_seq: seq, invoice_no: invoiceNo, invoice_date: invoiceDate, vendor_details_id: f.supplierId, city_id: f.cityId, vendor_address_details_id: address.id,
        supplier_invoice_no: bill.no, supplier_invoice_date: bill.date, attachment: bill.file, bill_name: supplier.name, bill_address: address.address ?? "", bill_gstin: address.gstin ?? "", bill_pan: address.pan ?? "",
        state_id: address.stateId ?? 0, state_code: address.stateCode ?? 0, gross_total: T.gross, discount_total: T.discount, taxable_total: T.taxable, gst_applicable: address.gstApplicable ? "1" : "0", gst_per: address.gstPer, gst_total: T.gst,
        round_off: T.roundOff, invoice_total: T.invoiceTotal, tds_applicable: address.tdsApplicable ? "1" : "0", tds_per: address.tdsPer, tds_total: T.tds, payable_total: T.payable, create_by: employeeOf(req),
      }, tx);
      for (const b of found) await Inv.insertInvoiceBooking(invoiceId, b.id, b.purchaseId, b.total, tx);
      const done = await Inv.markBilled(ids, invoiceId, D.billedBillType, D.unbilledBillType, tx);
      if (done !== ids.length) throw new AppError(409, "NOT_BILLABLE", "Some of the ticked duties were just billed. Search again.");
      for (const b of found) await Booking.insertActivity(b.id, `${C.activity.created}: ${invoiceNo}`, employeeOf(req), tx);
      return { id: invoiceId, invoiceNo, total: T.invoiceTotal, payable: T.payable, tds: T.tds, bookings: found.length };
    });
  } catch (err) { await dropUpload(req); throw err; }
}

/** The stored file of an invoice: its name on disk and the name to show. */
async function fileOf(req, id) {
  const r = await Inv.fileOf(id, scopeFilter(req, "i.company_details_id"));
  if (!r || !r.file) throw new AppError(404, "NOT_FOUND", "This invoice has no attachment.");
  return { name: r.file, label: `Supplier invoice ${r.invoiceNo}` };
}

module.exports = { options, cities, search, create, fileOf };
