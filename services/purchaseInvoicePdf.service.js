/**
 * The PDF of a saved purchase invoice (Download and the email attachment): the same sheet as the screen (PurchaseInvoiceView.tsx) on A4 landscape - To / From,
 * one row per duty, the summary. Input = the object `purchaseInvoice.service.view` returns.
 */
const PDFDocument = require("pdfkit");

const M = 22;
const PW = 841.89, PH = 595.28;
const W = PW - M * 2, BOTTOM = PH - M;
const dmy = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("-") : "");
const inr = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const km = (n) => inr(n).replace(/\.00$/, "");
const HEAD = ["Sr.", "Booking No", "Passenger", "Vehicle Type", "Vehicle No.", "Duty Type", "S.Date", "T.Time", "T.km", "Price", "Ex. Hr Amt.", "Ex. Km Amt.", "Toll Tax", "Parking", "Driver Allow.", "Others", "Subtotal"];
const RATIOS = [22, 78, 62, 46, 52, 54, 44, 52, 40, 42, 40, 40, 36, 36, 42, 36, 48];
const SCALE = W / RATIOS.reduce((a, b) => a + b, 0);
const COLW = RATIOS.map((r) => r * SCALE);
const XS = COLW.reduce((a, w) => [...a, a[a.length - 1] + w], [M]);
const NUMERIC = new Set([9, 10, 11, 12, 13, 14, 15, 16]);

function draw(doc, v) {
  let y = M;
  const font = (bold, size) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor("#0f172a");
  const line = (x1, y1, x2, y2, w = 0.6) => doc.lineWidth(w).moveTo(x1, y1).lineTo(x2, y2).strokeColor("#1e293b").stroke();
  const box = (x, t, w, h, fill) => { if (fill) doc.rect(x, t, w, h).fillColor(fill).fill(); doc.lineWidth(0.7).strokeColor("#1e293b").rect(x, t, w, h).stroke(); };
  const high = (text, w, bold, size) => { font(bold, size); return doc.heightOfString(String(text ?? ""), { width: w }); };
  const cancelled = v.status !== "1";

  if (cancelled) { doc.rect(M, y, W, 16).fillColor("#dc2626").fill(); doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(9.5).text(`CANCELLED INVOICE${v.cancelledAt ? ` - ${dmy(v.cancelledAt)}` : ""}`, M, y + 4, { width: W, align: "center" }); y += 20; }
  font(true, 17); doc.text("PURCHASE INVOICE", M, y, { width: W, align: "center", characterSpacing: 1 }); y = doc.y + 8;

  // To / From
  const half = W / 2;
  const party = (x, heading, p, phone, extra) => {
    const code = p.stateCode !== null && p.stateCode !== "" && p.stateCode !== 0 && p.stateCode !== undefined ? String(p.stateCode).padStart(2, "0") : "";
    let yy = y + 5;
    font(false, 8.5); doc.text(heading, x + 6, yy, { width: half - 12 }); yy = doc.y + 2;
    font(true, 12); doc.text(String(p.name ?? "").toUpperCase(), x + 6, yy, { width: half - 12 }); yy = doc.y + 2;
    if (p.address) { font(false, 8.5); doc.text(p.address, x + 6, yy, { width: half - 12 }); yy = doc.y + 1; }
    if (phone) { font(false, 8.5); doc.text(`Ph No : ${phone}`, x + 6, yy, { width: half - 12 }); yy = doc.y + 1; }
    const facts = [["GST No", p.gstin], ["PAN", p.pan], ["State Name", p.state], ["State Code", code], ...extra].filter(([, t]) => t);
    yy += 3;
    for (let i = 0; i < facts.length; i += 2) {
      for (let j = 0; j < 2 && facts[i + j]; j++) { const [k, t] = facts[i + j]; font(true, 8.5); doc.text(`${k} : `, x + 6 + j * (half / 2), yy, { width: half / 2 - 8, continued: true }); font(false, 8.5); doc.text(String(t)); }
      yy += 12;
    }
    return yy - y + 4;
  };
  const top = y;
  const h1 = party(M, "To,", v.to, v.to.phones, [["Invoice No", v.invoiceNo], ["Invoice Date", dmy(v.invoiceDate)]]);
  const h2 = party(M + half, "From,", v.from, v.from.phone, [["Supplier Invoice No", v.supplierInvoiceNo], ["Supplier Invoice Date", dmy(v.supplierInvoiceDate)]]);
  const hh = Math.max(h1, h2);
  box(M, top, W, hh); line(M + half, top, M + half, top + hh);
  y = top + hh + 8;

  // duty table
  const head = () => {
    const hs = Math.max(...HEAD.map((t, i) => high(t, COLW[i] - 4, true, 7))) + 6;
    box(M, y, W, hs, "#f1f5f9");
    HEAD.forEach((t, i) => { font(true, 7); doc.text(t, XS[i] + 2, y + 3, { width: COLW[i] - 4, align: "center" }); if (i) line(XS[i], y, XS[i], y + hs); });
    y += hs;
  };
  const dataRow = (cells, bold) => {
    const hs = Math.max(13, ...cells.map((t, i) => high(t, COLW[i] - 4, bold, 7) + 5));
    if (y + hs > BOTTOM) { doc.addPage(); y = M; head(); }
    cells.forEach((t, i) => { font(bold, 7); doc.text(String(t), XS[i] + 2, y + 2.5, { width: COLW[i] - 4, align: NUMERIC.has(i) ? "right" : i === 0 ? "center" : "left" }); });
    line(M, y + hs, M + W, y + hs); XS.forEach((x) => line(x, y, x, y + hs)); y += hs;
  };
  head();
  for (const r of v.rows) dataRow([r.sr, r.bookingNo, String(r.passenger ?? "").toUpperCase(), String(r.vehicleType ?? "").toUpperCase(), r.vehicleNo, r.dutyType, dmy(r.startDate), `${r.usageHr}Hrs. : ${r.usageMin} Min.`, `${km(r.usageKm)} KM`,
    inr(r.price), inr(r.exHr), inr(r.exKm), inr(r.toll), inr(r.parking), inr(r.driverAllowance), inr(r.others), inr(r.subtotal)], false);
  const t = v.totals;
  dataRow(["", "", "", "", "", "", "Total", `${t.hr}Hrs. : ${t.min} Min.`, `${km(t.km)} KM`, "", "", "", inr(t.toll), inr(t.parking), inr(t.driverAllowance), inr(t.others), inr(t.subtotal)], true);
  y += 10;

  // summary
  const m = v.money;
  const carHire = Math.round((t.price + t.exHr + t.exKm) * 100) / 100;
  const lines = [["Total Car Hire Charges", inr(carHire)], ["Total Toll Tax Charges", inr(t.toll)], ["Total Parking Charges", inr(t.parking)], ["Total Others Charge", inr(t.others)], ["Total Driver Allowance", inr(t.driverAllowance)], ["Total Discount", `-${inr(m.discount)}`]];
  const sum = [["Sub Total", inr(m.gross), 1], m.discount > 0 && ["Discount", `-${inr(m.discount)}`], m.surcharge > 0 && ["Surcharge", inr(m.surcharge)], ...m.customRows.map((c) => [c.label, inr(c.amount)]), ["Taxable Amount", inr(m.taxable)],
    ...m.taxes.map((x) => [x.label, inr(x.amount)]), m.notes !== 0 && [m.notes > 0 ? "Debit Note" : "Credit Note", inr(Math.abs(m.notes))], m.roundOff !== 0 && ["Round Off", `${m.roundOff > 0 ? "" : "-"}${inr(Math.abs(m.roundOff))}`],
    ["Total Invoice Value", inr(m.total), 1], m.tds && [m.tds.label, inr(m.tds.amount)], ["Total Payable Amount", inr(m.payable), 1]].filter(Boolean);
  const all = [...lines.map(([l, a]) => [l, a, 0]), ...sum];
  const bw = 330, rh = 15, bx = M + W - bw;
  if (y + all.length * rh + 6 > BOTTOM) { doc.addPage(); y = M; }
  all.forEach(([label, amount, bold], i) => {
    const ty = y + i * rh, strong = bold === 1;
    box(bx, ty, bw, rh, strong ? "#f1f5f9" : undefined);
    font(strong, 9); doc.text(label, bx + 8, ty + 3.5, { width: bw * 0.62 });
    doc.text(amount, bx + bw * 0.55, ty + 3.5, { width: bw * 0.45 - 8, align: "right" });
  });
  y += all.length * rh + 8;
  if (v.notes) { font(false, 8.5); doc.text(`Notes: ${v.notes}`, M, y, { width: bx - M - 10 }); }
}

/** @returns {Promise<Buffer>} the invoice as a PDF file. */
function purchaseInvoicePdf(v) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: M, info: { Title: `Purchase invoice ${v.invoiceNo}` } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try { draw(doc, v); doc.end(); } catch (e) { reject(e); }
  });
}

module.exports = { purchaseInvoicePdf };
