/** The download of a report: Excel (one sheet, totals row, filters noted on top) or PDF (landscape, header repeated on every page). */
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");

const dmy = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("-") : "");
const inr = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dec = (n) => (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const NUMERIC = new Set(["money", "int", "decimal"]);
const text = (c, v) => (v === null || v === undefined ? "" : c.type === "date" ? dmy(v) : c.type === "money" ? inr(v) : c.type === "decimal" ? dec(v) : String(v));
/** Excel cell value: real numbers / dates so the sheet can be summed and sorted. */
const cell = (c, v) => (v === null || v === undefined || v === "" ? "" : c.type === "date" ? new Date(`${String(v).slice(0, 10)}T00:00:00Z`) : NUMERIC.has(c.type) ? Number(v) : String(v));

/** "From 01-04-2026 to 24-12-2026 · Customer: ..." (the period and the filters that were set). */
function subtitle(r, f) {
  const parts = [];
  if (f.from || f.to) parts.push(`${dmy(f.from) || "start"} to ${dmy(f.to) || "today"}`);
  for (const fl of r.filters) {
    if (fl.type === "enum" && f[fl.key]) parts.push(`${fl.label}: ${fl.options.find((o) => o.value === f[fl.key])?.label ?? f[fl.key]}`);
    if (fl.type === "id" && f[fl.key]) parts.push(`${fl.label} filtered`);
  }
  return parts.join(" · ");
}

async function excel(r, f, rows, sums) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(r.title.slice(0, 31), { views: [{ state: "frozen", ySplit: 3 }] });
  ws.mergeCells(1, 1, 1, r.columns.length);
  ws.getCell(1, 1).value = r.title; ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.mergeCells(2, 1, 2, r.columns.length);
  ws.getCell(2, 1).value = `${subtitle(r, f)}${subtitle(r, f) ? " · " : ""}${rows.length} row(s)`; ws.getCell(2, 1).font = { italic: true, color: { argb: "FF475569" } };
  const head = ws.getRow(3);
  r.columns.forEach((c, i) => {
    const cl = head.getCell(i + 1);
    cl.value = c.header; cl.font = { bold: true, color: { argb: "FFFFFFFF" } }; cl.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
    cl.alignment = { vertical: "middle", wrapText: true, horizontal: NUMERIC.has(c.type) ? "right" : "left" };
    ws.getColumn(i + 1).width = c.type === "money" ? 15 : NUMERIC.has(c.type) ? 10 : c.type === "date" ? 12 : 24;
    ws.getColumn(i + 1).numFmt = c.type === "money" ? "#,##0.00" : c.type === "decimal" ? "#,##0.##" : c.type === "int" ? "0" : c.type === "date" ? "dd-mm-yyyy" : undefined;
  });
  head.height = 30;
  for (const row of rows) ws.addRow(r.columns.map((c) => cell(c, row[c.key])));
  if (r.columns.some((c) => c.total)) {
    const t = ws.addRow(r.columns.map((c, i) => (c.total ? Number(sums[c.key] ?? 0) : i === 0 ? "Total" : "")));
    t.font = { bold: true }; t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  }
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: r.columns.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function pdf(r, f, rows, sums) {
  const M = 24, H = 595.28, Wpage = 841.89, FONT = 7, PAD = 3;
  const W = Wpage - M * 2;
  // dates and amounts keep one line (fixed widths); the text columns share what is left
  const FIXED = { date: 46, money: 56, decimal: 42, int: 36 };
  const fixed = r.columns.reduce((t, c) => t + (FIXED[c.type] ?? 0), 0);
  const texts = r.columns.filter((c) => !FIXED[c.type]).length;
  const scale = texts && fixed > W * 0.75 ? (W * 0.75) / fixed : !texts ? W / fixed : 1;
  const textW = texts ? (W - fixed * scale) / texts : 0;
  const widths = r.columns.map((c) => (FIXED[c.type] ? FIXED[c.type] * scale : textW));
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: M, autoFirstPage: false, info: { Title: r.title } });
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  const h = (t, w, bold) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(FONT).heightOfString(String(t), { width: w - PAD * 2 }) + PAD * 2;
  let y = 0, pageNo = 0;
  const header = () => {
    doc.addPage(); pageNo += 1;
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#0f172a").text(r.title, M, M - 4, { width: W * 0.7 });
    doc.font("Helvetica").fontSize(7.5).fillColor("#475569").text(`${subtitle(r, f)}${subtitle(r, f) ? " · " : ""}${rows.length} row(s) · page ${pageNo}`, M, doc.y + 1, { width: W });
    y = doc.y + 6;
    const hh = Math.max(...r.columns.map((c, i) => h(c.header, widths[i], true)));
    doc.rect(M, y, W, hh).fill("#1d4ed8");
    let x = M;
    r.columns.forEach((c, i) => { doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(FONT).text(c.header, x + PAD, y + PAD, { width: widths[i] - PAD * 2, align: NUMERIC.has(c.type) ? "right" : "left" }); x += widths[i]; });
    y += hh;
  };
  const line = (cells, bold, shade) => {
    const hh = Math.max(...cells.map((t, i) => h(t, widths[i], bold)));
    if (y + hh > H - M) header();
    if (shade) doc.rect(M, y, W, hh).fill(shade);
    let x = M;
    cells.forEach((t, i) => { doc.fillColor("#0f172a").font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(FONT).text(t, x + PAD, y + PAD, { width: widths[i] - PAD * 2, align: NUMERIC.has(r.columns[i].type) ? "right" : "left" }); x += widths[i]; });
    doc.moveTo(M, y + hh).lineTo(M + W, y + hh).lineWidth(0.3).strokeColor("#cbd5e1").stroke();
    y += hh;
  };
  header();
  rows.forEach((row, n) => line(r.columns.map((c) => text(c, row[c.key])), false, n % 2 ? "#f8fafc" : null));
  if (!rows.length) doc.font("Helvetica-Oblique").fontSize(9).fillColor("#64748b").text("Nothing matches these filters.", M, y + 8);
  else if (r.columns.some((c) => c.total)) line(r.columns.map((c, i) => (c.total ? text(c, sums[c.key]) : i === 0 ? "Total" : "")), true, "#f1f5f9");
  doc.end();
  return done;
}

async function buildFile(r, f, rows, sums, format) {
  const stamp = [f.from, f.to].filter(Boolean).join("-to-") || new Date().toISOString().slice(0, 10);
  const name = `${r.key}-${stamp}`;
  return format === "xlsx"
    ? { buffer: await excel(r, f, rows, sums), filename: `${name}.xlsx`, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
    : { buffer: await pdf(r, f, rows, sums), filename: `${name}.pdf`, contentType: "application/pdf" };
}

module.exports = { buildFile };
