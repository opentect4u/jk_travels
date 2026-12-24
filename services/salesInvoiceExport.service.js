/** Download of the sales invoice list as Excel: every invoice matching the stage, filters, dates and search of the screen (all pages), one row each. */
const ExcelJS = require("exceljs");
const Inv = require("../models/salesInvoice.model");
const config = require("../config");
const { AppError } = require("../utils/errors");

const MAX_ROWS = 5000;
const dmy = (iso) => (iso ? String(iso).split("-").reverse().join("-") : "");
const billingLabel = (v) => config.salesInvoices.billingFrom.find((b) => b.value === v)?.label ?? "";
const statusOf = (r) => (r.status === "0" ? "Cancelled" : r.payable - r.received > 0 && r.received <= 0 ? "Unpaid" : r.payable - r.received > 0 ? "Part paid" : "Paid");

const COLUMNS = [
  { header: "Status", width: 12, get: statusOf },
  { header: "Invoice For", width: 22, get: (r) => billingLabel(r.billingFrom) },
  { header: "Customer", width: 28, get: (r) => r.customer },
  { header: "Division", width: 22, get: (r) => r.division },
  { header: "Booked By", width: 24, get: (r) => r.bookedBy },
  { header: "Guest", width: 28, get: (r) => r.guests },
  { header: "Start Date", width: 16, get: (r) => r.startDates },
  { header: "Invoice Number", width: 20, get: (r) => r.invoiceNo },
  { header: "Invoice Date", width: 12, get: (r) => dmy(r.invoiceDate) },
  { header: "GST Number", width: 18, get: (r) => r.gstin },
  { header: "Tax Amount", width: 14, number: true, get: (r) => r.taxable },
  { header: "GST Amount", width: 14, number: true, get: (r) => r.tax },
  { header: "Invoice Amount", width: 15, number: true, get: (r) => r.total },
];

/** { buffer, filename, contentType } for GET /sales-invoices/export (the list's own query parameters). */
async function build(req, f, q) {
  const { scopeFilter } = require("../utils/scope");
  const found = await Inv.exportRows(scopeFilter(req, "i.company_details_id"), f, q, MAX_ROWS);
  if (found.length > MAX_ROWS) throw new AppError(413, "TOO_MANY_ROWS", `More than ${MAX_ROWS} invoices match. Narrow the dates or the filters.`);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sales invoices", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = COLUMNS.map((c) => ({ header: c.header, width: c.width, style: c.number ? { numFmt: "#,##0.00" } : { alignment: { vertical: "top", wrapText: true } } }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 28;
  for (const r of found) ws.addRow(COLUMNS.map((c) => c.get(r) ?? ""));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };
  const stage = f.stage === "all" ? "all" : f.stage;
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `sales-invoices-${stage}-${new Date().toISOString().slice(0, 10)}.xlsx`, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}

module.exports = { build };
