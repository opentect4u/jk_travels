/**
 * Download of the booking list as Excel or PDF: every booking that matches the tab, the date frame, the filters and the search of the screen (not only the page on screen),
 * one row per booking with all its data. Needs "upcoming-bookings.export".
 */
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const config = require("../config");
const List = require("../models/bookingList.model");
const { parseListQuery } = require("../utils/listQuery");
const { AppError } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");

const U = config.upcomingBookings;
const D = U.download;
const dmy = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("-") : "");
const stamp = (s) => (s ? `${dmy(s)} ${String(s).slice(11, 16)}` : "");
const num = (v) => (v === null || v === undefined || v === "" ? "" : Number(v));
const yes = (v) => (v ? "Sent" : "");
const joined = (list, key) => list.map((x) => x[key]).filter(Boolean).join("; ");

/** The columns of the file: header, width (characters), what to read from a row, and `number` for amounts. One definition feeds both formats. */
const COLUMNS = [
  { header: "Booking No", width: 20, get: (r) => r.bookingNo },
  { header: "Status", width: 12, get: (r) => (D.statusLabels[r.status] ?? r.status) + (r.bookingType === "2" && ["2", "3"].includes(r.status) ? " (Unconfirmed)" : "") },
  { header: "Booking Type", width: 14, get: (r) => (r.bookingType === "2" ? "Unconfirmed" : "Confirmed") },
  { header: "Branch", width: 16, get: (r) => r.branch },
  { header: "Customer", width: 24, get: (r) => r.customer },
  { header: "Division", width: 20, get: (r) => r.division },
  { header: "Booked By", width: 20, get: (r) => r.personName },
  { header: "Booked By Phone", width: 14, get: (r) => r.personPhone },
  { header: "Guests", width: 26, get: (r) => joined(r.guests, "name") },
  { header: "Guest Phones", width: 18, get: (r) => joined(r.guests, "phone") },
  { header: "Group", width: 18, get: (r) => r.groupName },
  { header: "Event", width: 18, get: (r) => r.eventName },
  { header: "Start Date", width: 12, get: (r) => dmy(r.startDate) },
  { header: "End Date", width: 12, get: (r) => dmy(r.endDate) },
  { header: "Reporting Time", width: 10, get: (r) => r.reportingTime },
  { header: "Est. Drop Time", width: 10, get: (r) => r.dropTime },
  { header: "Garage Start", width: 17, get: (r) => stamp(r.dispatchAt) },
  { header: "City", width: 14, get: (r) => r.city },
  { header: "Vehicle Type", width: 14, get: (r) => r.vehicleType },
  { header: "Duty Type", width: 20, get: (r) => r.duty },
  { header: "Supplier", width: 20, get: (r) => r.supplier },
  { header: "Vehicle No", width: 14, get: (r) => r.carNo },
  { header: "Driver", width: 18, get: (r) => r.driverName },
  { header: "Driver Phone", width: 14, get: (r) => r.driverPhone },
  { header: "Reporting Address", width: 32, get: (r) => r.reportingAddress },
  { header: "Drop Address", width: 32, get: (r) => r.dropAddress },
  { header: "Flight / Train", width: 12, get: (r) => r.flightTrainNumber },
  { header: "Customer Remarks", width: 26, get: (r) => r.remarks },
  { header: "JK Remarks", width: 26, get: (r) => r.operatorNotes },
  { header: "Bill To", width: 12, get: (r) => (r.billTo === "2" ? "Personal" : "Company / Customer") },
  { header: "Labels", width: 18, get: (r) => joined(r.labels, "name") },
  { header: "Min Hr", width: 8, number: true, get: (r) => num(r.minHr) },
  { header: "Min KM", width: 8, number: true, get: (r) => num(r.minKm) },
  { header: "Basic Rate", width: 11, number: true, get: (r) => num(r.basicRate) },
  { header: "Extra Hr Rate", width: 11, number: true, get: (r) => num(r.extraHrRate) },
  { header: "Extra KM Rate", width: 11, number: true, get: (r) => num(r.extraKmRate) },
  { header: "Confirmation: Booked By", width: 13, get: (r) => yes(r.sentConfirmBookedBy) },
  { header: "Confirmation: Guest", width: 13, get: (r) => yes(r.sentConfirmGuest) },
  { header: "Vehicle Details: Booked By", width: 15, get: (r) => (r.sentDetailsBookedBy ? (r.detailsUpdatedBookedBy ? "Sent (Updated)" : "Sent") : "") },
  { header: "Vehicle Details: Guest", width: 15, get: (r) => (r.sentDetailsGuest ? (r.detailsUpdatedGuest ? "Sent (Updated)" : "Sent") : "") },
  { header: "Guest Details: Supplier", width: 13, get: (r) => yes(r.sentSupplier) },
  { header: "Guest Details: Driver", width: 13, get: (r) => yes(r.sentDriver) },
  { header: "Created At", width: 17, get: (r) => stamp(r.createdAt) },
  { header: "Created By", width: 16, get: (r) => r.createdBy },
];

async function rows(req, f) {
  const q = parseListQuery(req.query, { sortable: List.SORTABLE, defaultSort: "date", defaultDir: "desc", searchable: List.SEARCHABLE });
  const { rows: found, total } = await List.list(scopeFilter(req, "bd.company_details_id"), f, q, { soon: U.soonMinutes, tz: U.timezone }, null, { download: D.maxRows });
  if (total > D.maxRows) throw new AppError(413, "TOO_MANY_ROWS", `${total} bookings match; a download holds at most ${D.maxRows}. Narrow the dates or the filters.`);
  return found;
}

async function excel(data, title) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Bookings", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  ws.columns = COLUMNS.map((c) => ({ header: c.header, width: c.width, style: c.number ? { numFmt: "#,##0.##" } : { alignment: { vertical: "top", wrapText: true } } }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 32;
  for (const r of data) ws.addRow(COLUMNS.map((c) => c.get(r) ?? ""));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };
  wb.title = title;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** One wide page (as wide as the columns need) so a booking stays on ONE row; the header repeats on every page. */
function pdf(data, title) {
  const FONT = 6.5, PAD = 3, MARGIN = 24, HEIGHT = 842;
  const widths = COLUMNS.map((c) => Math.max(34, Math.round(c.width * 4.2)));
  const total = widths.reduce((a, b) => a + b, 0);
  const doc = new PDFDocument({ size: [total + MARGIN * 2, HEIGHT], margin: MARGIN, autoFirstPage: false, bufferPages: false });
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  const cellH = (text, w, font) => doc.font(font).fontSize(FONT).heightOfString(String(text ?? ""), { width: w - PAD * 2 }) + PAD * 2;
  let y = 0;
  const header = () => {
    doc.addPage();
    doc.font("Helvetica-Bold").fontSize(11).fillColor("#0f172a").text(title, MARGIN, MARGIN - 6, { lineBreak: false });
    y = MARGIN + 14;
    const h = Math.max(...COLUMNS.map((c, i) => cellH(c.header, widths[i], "Helvetica-Bold")));
    let x = MARGIN;
    doc.rect(MARGIN, y, total, h).fill("#1d4ed8");
    COLUMNS.forEach((c, i) => { doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(FONT).text(c.header, x + PAD, y + PAD, { width: widths[i] - PAD * 2 }); x += widths[i]; });
    y += h;
  };
  header();
  data.forEach((r, n) => {
    const cells = COLUMNS.map((c) => String(c.get(r) ?? ""));
    const h = Math.max(...cells.map((t, i) => cellH(t, widths[i], "Helvetica")));
    if (y + h > HEIGHT - MARGIN) header();
    if (n % 2) doc.rect(MARGIN, y, total, h).fill("#f1f5f9");
    let x = MARGIN;
    cells.forEach((t, i) => { doc.fillColor("#0f172a").font("Helvetica").fontSize(FONT).text(t, x + PAD, y + PAD, { width: widths[i] - PAD * 2 }); x += widths[i]; });
    doc.moveTo(MARGIN, y + h).lineTo(MARGIN + total, y + h).lineWidth(0.3).strokeColor("#cbd5e1").stroke();
    y += h;
  });
  if (!data.length) doc.font("Helvetica-Oblique").fontSize(9).fillColor("#64748b").text("No bookings match these dates and filters.", MARGIN, y + 8, { lineBreak: false });
  doc.end();
  return done;
}

/** { buffer, filename, contentType } for GET /booking-list/export?format=xlsx|pdf plus the screen's own filters. */
async function build(req, f) {
  const format = req.query.format === "pdf" ? "pdf" : req.query.format === "xlsx" ? "xlsx" : null;
  if (!format) throw new AppError(400, "VALIDATION_ERROR", "Choose Excel or PDF.");
  const data = await rows(req, f);
  const tab = U.tabs.find((t) => t.value === (req.query.tab || U.tabs[0].value));
  const title = `${tab?.label ?? "Bookings"} bookings · ${dmy(f.from)} to ${dmy(f.to)} · ${data.length} booking${data.length === 1 ? "" : "s"}`;
  const name = `bookings-${tab?.value ?? "list"}-${f.from}-to-${f.to}`;
  return format === "xlsx"
    ? { buffer: await excel(data, title), filename: `${name}.xlsx`, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
    : { buffer: await pdf(data, title), filename: `${name}.pdf`, contentType: "application/pdf" };
}

module.exports = { build };
