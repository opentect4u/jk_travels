/** The PDF of a purchase payment voucher (Download and the email attachment). Input = the object `purchasePayment.service.view` returns. Same page as the screen's "View & print". */
const PDFDocument = require("pdfkit");
const { inWords } = require("./salesInvoicePdf.service");

const M = 36;
const W = 595.28 - M * 2;
const dmy = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("-") : "");
const inr = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function draw(doc, v) {
  const c = v.company ?? {};
  const cancelled = v.status === "3";
  const font = (bold, size) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor("#0f172a");
  const box = (x, y, w, h, fill) => { if (fill) doc.rect(x, y, w, h).fillColor(fill).fill(); doc.lineWidth(1).strokeColor("#1e293b").rect(x, y, w, h).stroke(); };
  const top = M;
  let y = top + 10;
  if (cancelled) { doc.rect(M, y, W, 18).fillColor("#dc2626").fill(); doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10).text("CANCELLED PAYMENT", M, y + 5, { width: W, align: "center" }); y += 24; }
  font(true, 22); doc.text(String(c.name || v.billingName || "").toUpperCase(), M, y, { width: W, align: "center" }); y = doc.y + 4;
  if (c.address) { font(true, 11); doc.text(c.address, M, y, { width: W, align: "center" }); y = doc.y + 2; }
  if (c.phones) { font(false, 9.5); doc.text(`Ph: ${c.phones}`, M, y, { width: W, align: "center" }); y = doc.y + 1; }
  if (c.email) { font(false, 9.5); doc.text(`Email: ${c.email}`, M, y, { width: W, align: "center" }); y = doc.y + 1; }
  y += 8;
  box(M, y, W, 22, "#f1f5f9"); font(true, 12); doc.text("PAYMENT VOUCHER", M, y + 6, { width: W, align: "center", characterSpacing: 2 }); y += 22;

  const cash = !v.chqTxnNo && !v.bankId;
  const rows = [["Payment no.", v.paymentNo, true], ["Payment date", dmy(v.paymentDate)], ["Paid to", v.supplier, true], ["Payment type", v.paymentType], ["Payment mode", v.paymentMode],
    !cash && ["Cheque / txn. no.", v.chqTxnNo], !cash && v.chqTxnDate && ["Cheque / txn. date", dmy(v.chqTxnDate)],
    !cash && v.bankName && ["Paid from bank", `${v.bankAccountNo} (${v.bankHolder} - ${v.bankName}${v.bankBranch ? `, ${v.bankBranch}` : ""})`], v.remarks && ["Remarks", v.remarks]].filter(Boolean);
  const rowTop = y;
  y += 10;
  for (const [k, t, bold] of rows) {
    font(true, 10.5); doc.text(k, M + 14, y, { width: 130 });
    font(!!bold, 10.5); doc.text(`: ${t ?? ""}`, M + 150, y, { width: W - 164 });
    y = Math.max(doc.y, y + 13) + 5;
  }
  y += 5;
  box(M, rowTop, W, y - rowTop);

  y += 14;
  box(M, y, W, 40, "#f8fafc");
  font(true, 11); doc.text("AMOUNT PAID", M + 14, y + 14, { width: 200 });
  font(true, 20); doc.text(`Rs ${inr(v.amount)}`, M + 200, y + 9, { width: W - 214, align: "right" });
  y += 54;
  const paise = Math.round((v.amount - Math.floor(v.amount)) * 100);
  font(true, 10.5); doc.text("In words: ", M, y, { continued: true }).font("Helvetica").text(`Rupees ${inWords(Math.floor(v.amount))}${paise > 0 ? ` and ${inWords(paise)} Paise` : ""} Only`, { width: W });
  y = doc.y + 56;
  const half = (W - 30) / 2;
  doc.lineWidth(0.8).strokeColor("#1e293b").moveTo(M, y).lineTo(M + half, y).moveTo(M + half + 30, y).lineTo(M + W, y).stroke();
  font(true, 9.5); doc.text("Supplier signature", M, y + 4, { width: half, align: "center" });
  doc.text(`For ${c.name || v.billingName} - Authorised signatory`, M + half + 30, y + 4, { width: half, align: "center" });
  font(false, 8.5); doc.fillColor("#64748b").text("This is a computer generated payment voucher.", M, y + 40, { width: W, align: "center" });
}

/** @returns {Promise<Buffer>} the payment voucher as a PDF file. */
function paymentPdf(v) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: M, info: { Title: `Payment ${v.paymentNo}`, Author: v.billingName || "" } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try { draw(doc, v); doc.end(); } catch (e) { reject(e); }
  });
}

module.exports = { paymentPdf };
