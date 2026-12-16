/** The PDF of a sales settlement (Download and the email attachment). Input = the object `salesSettlement.service` `load` returns. Same statement as the screen's "View & print". */
const PDFDocument = require("pdfkit");
const { inWords } = require("./salesInvoicePdf.service");

const M = 36;
const W = 595.28 - M * 2;
const dmy = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("-") : "");
const inr = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function draw(doc, v) {
  const c = v.company ?? {};
  const cancelled = v.status === "2";
  const font = (bold, size) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor("#0f172a");
  let y = M + 6;
  if (cancelled) { doc.rect(M, y, W, 18).fillColor("#dc2626").fill(); doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10).text("CANCELLED SETTLEMENT", M, y + 5, { width: W, align: "center" }); y += 24; }
  font(true, 22); doc.text(String(c.name || v.billingName || "").toUpperCase(), M, y, { width: W, align: "center" }); y = doc.y + 4;
  if (c.address) { font(true, 11); doc.text(c.address, M, y, { width: W, align: "center" }); y = doc.y + 2; }
  if (c.phones) { font(false, 9.5); doc.text(`Ph: ${c.phones}`, M, y, { width: W, align: "center" }); y = doc.y + 1; }
  if (c.email) { font(false, 9.5); doc.text(`Email: ${c.email}`, M, y, { width: W, align: "center" }); y = doc.y + 1; }
  y += 8;
  doc.rect(M, y, W, 22).fillColor("#f1f5f9").fill().lineWidth(1).strokeColor("#1e293b").rect(M, y, W, 22).stroke();
  font(true, 12); doc.text("SETTLEMENT STATEMENT", M, y + 6, { width: W, align: "center", characterSpacing: 2 }); y += 34;

  font(true, 10.5); doc.text("Customer", M, y, { width: 80 }); font(true, 10.5); doc.text(`: ${v.customer}`, M + 80, y, { width: W / 2 - 80 });
  font(true, 10.5); doc.text("Settlement no.", M + W / 2, y, { width: 90 }); font(true, 10.5); doc.text(`: ${v.settlementNo}`, M + W / 2 + 90, y, { width: W / 2 - 90 });
  y = Math.max(doc.y, y + 14) + 4;
  font(true, 10.5); doc.text("Date", M + W / 2, y, { width: 90 }); font(false, 10.5); doc.text(`: ${dmy(v.settlementDate)}`, M + W / 2 + 90, y, { width: W / 2 - 90 });
  y = doc.y + 12;

  const table = (title, rows, split) => {
    if (y > 700) { doc.addPage(); y = M; }
    font(true, 10.5); doc.text(title.toUpperCase(), M, y); y = doc.y + 4;
    const cols = split ? [30, 190, 80, 90, 92.28] : [30, 282.28, 80, 100];
    const heads = split ? ["Sr", "Invoice no.", "Date", "Balance (Rs)", "Applied (Rs)"] : ["Sr", "Receipt no.", "Date", "Amount (Rs)"];
    const row = (cells, bold, fill) => {
      const h = 18;
      if (y + h > 790) { doc.addPage(); y = M; }
      if (fill) doc.rect(M, y, W, h).fillColor(fill).fill();
      doc.lineWidth(0.6).strokeColor("#94a3b8").rect(M, y, W, h).stroke();
      let x = M;
      cells.forEach((t, i) => { font(bold, 9.5); doc.text(String(t), x + 5, y + 5, { width: cols[i] - 10, align: i >= cols.length - (split ? 2 : 1) ? "right" : "left", lineBreak: false }); x += cols[i]; });
      y += h;
    };
    row(heads, true, "#f1f5f9");
    if (!rows.length) row(["", "None", "", ...(split ? ["", ""] : [""])].slice(0, cols.length), false);
    rows.forEach((r, i) => row(split ? [i + 1, r.docNo, dmy(r.docDate), inr(r.amount), inr(r.applied)] : [i + 1, r.docNo, dmy(r.docDate), inr(r.amount)], false));
    y += 12;
  };
  table("Receipts settled", v.receipts, false);
  table("Invoices settled against", v.invoices, true);

  const applied = Math.round((v.receiptValue + v.tds + v.adjustment) * 100) / 100;
  const out = Math.round((v.invoiceValue - applied) * 100) / 100;
  if (y > 640) { doc.addPage(); y = M; }
  const lines = [["Invoice balance", v.invoiceValue], ["Receipt value", v.receiptValue], ["TDS", v.tds], ["Adjustment", v.adjustment], ["Outstanding", out, true]];
  const bx = M + W - 260;
  for (const [k, val, bold] of lines) {
    doc.lineWidth(0.6).strokeColor("#94a3b8").rect(bx, y, 260, 18).stroke();
    font(!!bold, 10); doc.text(k, bx + 6, y + 5, { width: 130, lineBreak: false }); doc.text(inr(val), bx + 130, y + 5, { width: 124, align: "right", lineBreak: false });
    y += 18;
  }
  y += 10;
  const paise = Math.round((applied - Math.floor(applied)) * 100);
  font(false, 9.5);
  doc.text(`Rupees ${inWords(Math.floor(applied))}${paise > 0 ? ` and ${inWords(paise)} Paise` : ""} Only applied to the invoices${out > 0 ? `; Rs ${inr(out)} remains outstanding` : ""}.`, M, y, { width: W, align: "right" });
  y = doc.y + 8;
  if (v.remarks) { font(true, 10); doc.text("Remarks: ", M, y, { continued: true }).font("Helvetica").text(v.remarks, { width: W }); y = doc.y + 8; }
  font(false, 8.5); doc.fillColor("#64748b").text("This is a computer generated statement.", M, y + 10, { width: W, align: "center" });
}

/** @returns {Promise<Buffer>} the settlement statement as a PDF file. */
function settlementPdf(v) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: M, info: { Title: `Settlement ${v.settlementNo}`, Author: v.billingName || "" } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try { draw(doc, v); doc.end(); } catch (e) { reject(e); }
  });
}

module.exports = { settlementPdf };
