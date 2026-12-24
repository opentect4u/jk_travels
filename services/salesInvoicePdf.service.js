/**
 * The PDF of a saved sales invoice (Download and the email attachment). It draws the same tax invoice as the screen (InvoiceView.tsx): letterhead, customer + invoice facts,
 * one block per booking with its sub rows, the totals, company / bank details and the signature box. Input = the object `salesInvoice.service.view` returns.
 */
const PDFDocument = require("pdfkit");
const { RCM_NOTE } = require("../utils/invoiceTax");
const { round2 } = require("../utils/invoiceCalc");

const M = 28; // page margin
const W = 595.28 - M * 2; // usable width of A4
const BOTTOM = 841.89 - M;
const COLS = [{ w: 28, h: "Sr", a: "center" }, { w: 235, h: "Description", a: "left" }, { w: 62, h: "Rate", a: "right" }, { w: 60, h: "Quantity", a: "center" }, { w: 72, h: "Amount", a: "right" }, { w: 82, h: "Total Amount", a: "right" }];
const PAD = 4;

const dmy = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("-") : "");
const inr = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const below100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`);
const below1000 = (n) => (n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${below100(n % 100)}` : ""}` : below100(n));
/** Whole rupees in the Indian way (crore, lakh, thousand). */
function inWords(value) {
  const n = Math.floor(Math.abs(value));
  if (n <= 0) return "Zero";
  const parts = [];
  const crore = Math.floor(n / 1e7), lakh = Math.floor((n % 1e7) / 1e5), thousand = Math.floor((n % 1e5) / 1e3), rest = n % 1e3;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  return parts.join(" ");
}

/** Draws the invoice on `doc` (already created). */
function draw(doc, v) {
  const c = v.company ?? {};
  const cancelled = v.status !== "1";
  let y = M;
  const line = (x1, y1, x2, y2, w = 0.7) => doc.lineWidth(w).moveTo(x1, y1).lineTo(x2, y2).strokeColor("#1e293b").stroke();
  const box = (x, y0, w, h, fill) => { if (fill) doc.rect(x, y0, w, h).fillColor(fill).fill(); doc.lineWidth(0.7).strokeColor("#1e293b").rect(x, y0, w, h).stroke(); };
  const font = (bold, size) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor("#0f172a");
  const high = (text, w, bold, size) => { font(bold, size); return doc.heightOfString(String(text), { width: w }); };
  const need = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = M; return true; } return false; };

  if (cancelled) { font(true, 11); doc.rect(M, y, W, 18).fillColor("#dc2626").fill(); doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10).text("CANCELLED INVOICE", M, y + 5, { width: W, align: "center" }); y += 22; }

  // letterhead
  font(true, 20); doc.text(String(c.name || v.billingName || "").toUpperCase(), M, y, { width: W, align: "center" }); y = doc.y + 3;
  if (c.address) { font(true, 10.5); doc.text(c.address, M, y, { width: W, align: "center" }); y = doc.y + 2; }
  if (c.phones) { font(false, 9); doc.text(`Ph: ${c.phones}`, M, y, { width: W, align: "center" }); y = doc.y + 1; }
  if (c.email) { font(false, 9); doc.text(`Email: ${c.email}`, M, y, { width: W, align: "center" }); y = doc.y + 1; }
  y += 5;
  box(M, y, W, 18, "#f1f5f9"); font(true, 11); doc.text("TAX INVOICE", M, y + 4.5, { width: W, align: "center", characterSpacing: 2 }); y += 18;

  // customer + facts
  const leftW = W * 0.6 - 10, rightX = M + W * 0.6, rightW = W * 0.4 - 8;
  const stateLine = v.billState ? `${v.billState}${v.billStateCode ? ` (Code : ${String(v.billStateCode).padStart(2, "0")})` : ""}` : "";
  const b2c = v.invoiceType === "B2C";
  const left = (b2c
    ? [["Guest", v.billName], ["Address", v.billAddress], ["Phone", v.billPhone], ["GST No.", v.billGstin || "Un-Registered"], ["PAN No.", v.billPan || "Un-Registered"]]
    : [["Customer", `${v.billName}${v.billDivision ? ` - ${v.billDivision}` : ""}`], ["Address", v.billAddress], ["State", stateLine], ["Phone", v.billPhone], ["GST No.", v.billGstin], ["PAN No.", v.billPan]]).filter(([, t]) => t);
  const right = [["Invoice No", v.invoiceNo], ["Invoice Date", dmy(v.invoiceDate)], v.dueDate && ["Due Date", dmy(v.dueDate)], (v.periodFrom || v.periodTo) && ["Period", `${dmy(v.periodFrom)} to ${dmy(v.periodTo)}`], v.poNumber && ["P.O. No", v.poNumber]].filter(Boolean);
  const heights = left.map(([, t]) => Math.max(11, high(t, leftW - 58, false, 9.5))), rh = right.map(([, t]) => Math.max(11, high(t, rightW - 70, true, 9.5)));
  const secH = Math.max(heights.reduce((a, b) => a + b + 2, 0), rh.reduce((a, b) => a + b + 2, 0)) + 10;
  const secTop = y;
  let ly = y + 5;
  left.forEach(([k, t], i) => { font(true, 9.5); doc.text(k, M + 6, ly, { width: 54 }); font(i === 0, 9.5); doc.text(`: ${t}`, M + 60, ly, { width: leftW - 58 }); ly += heights[i] + 2; });
  let ry = y + 5;
  right.forEach(([k, t], i) => { font(true, 9.5); doc.text(k, rightX + 6, ry, { width: 66 }); font(true, 9.5); doc.text(`: ${t}`, rightX + 72, ry, { width: rightW - 70 }); ry += rh[i] + 2; });
  box(M, secTop, W, secH); line(rightX, secTop, rightX, secTop + secH);
  y = secTop + secH + 8;

  // the table
  const head = () => {
    box(M, y, W, 18, "#f1f5f9");
    let x = M;
    for (const col of COLS) { font(true, 8.5); doc.text(col.h.toUpperCase(), x + 2, y + 5.5, { width: col.w - 4, align: "center" }); line(x, y, x, y + 18); x += col.w; }
    line(M + W, y, M + W, y + 18); y += 18;
  };
  head();
  const xs = COLS.reduce((a, col) => [...a, a[a.length - 1] + col.w], [M]);
  /** One table row: cells = text per column ("" = none), `rowSpanned` columns are drawn by the caller. */
  const row = (cells, { bold = false, minH = 14, size = 9 } = {}) => {
    const hs = cells.map((t, i) => (t === null ? 0 : high(t, COLS[i].w - PAD * 2, bold, size) + 6));
    const h = Math.max(minH, ...hs);
    return { h, draw: (top) => cells.forEach((t, i) => { if (t === null) return; font(bold || i === 5, size); doc.text(String(t), xs[i] + PAD, top + 3, { width: COLS[i].w - PAD * 2, align: COLS[i].a === "center" ? "center" : COLS[i].a }); }) };
  };

  // group the lines: one block per SR (booking row + its sub rows), then rows of no booking
  const blocks = [], loose = [];
  for (const l of v.lines) { if (l.kind === "booking") blocks.push([l]); else if (l.kind === "extra") blocks[blocks.length - 1]?.push(l); else loose.push(l); }
  const taxes = loose.filter((l) => l.kind === "tax");

  for (const b of blocks) {
    const d = b[0].detail ?? {};
    const detailText = [`Booking ID : ${d.bookingNo ?? ""}`, `Guest Name : ${d.guests ?? ""}`, `Date : ${d.date ?? ""}`, `Vehicle No : ${d.vehicleNo || "-"}   |   Vehicle Type : ${d.vehicleType || "-"}`, `Duty Type : ${d.dutyType || "-"}   |   City : ${d.city || "-"}`, `Total Usage : ${d.usage ?? ""}`, ...(d.remarks ? [`Remarks : ${d.remarks}`] : [])].join("\n");
    const first = row(["", detailText, b[0].rate !== null ? inr(b[0].rate) : "", b[0].qty ?? "", inr(b[0].amount), null]);
    const subs = b.slice(1).map((l) => row(["", l.description, l.rate !== null ? inr(l.rate) : "", l.qty !== null ? `${l.qty}${l.unit ? ` ${l.unit}` : ""}` : "", inr(l.amount), null]));
    const total = first.h + subs.reduce((t, s) => t + s.h, 0);
    if (y + total > BOTTOM) { doc.addPage(); y = M; head(); }
    const top = y;
    first.draw(y); y += first.h; line(M, y, M + W, y);
    for (const s of subs) { s.draw(y); y += s.h; line(M, y, M + W, y); }
    // Sr and total amount span the block
    font(false, 9); doc.text(String(b[0].sr), xs[0], top + total / 2 - 5, { width: COLS[0].w, align: "center" });
    font(true, 10); doc.text(inr(round2(b.reduce((t, l) => t + l.amount, 0))), xs[5] + PAD, top + total / 2 - 5, { width: COLS[5].w - PAD * 2, align: "right" });
    xs.forEach((x) => line(x, top, x, y));
  }
  for (const l of loose.filter((x) => x.kind === "custom" || x.kind === "note")) {
    const r = row(["", l.description, l.rate !== null ? inr(l.rate) : "", l.qty ?? "", l.kind === "note" ? "" : inr(l.amount), l.kind === "note" ? "" : inr(l.amount)]);
    if (y + r.h > BOTTOM) { doc.addPage(); y = M; head(); }
    r.draw(y); line(M, y + r.h, M + W, y + r.h); xs.forEach((x) => line(x, y, x, y + r.h)); y += r.h;
  }
  y += 8;

  // totals
  const grossTaxable = round2(v.taxable + v.discount - v.surcharge);
  const gross = round2(grossTaxable + v.nonTaxable);
  const totals = [["Total", gross], v.discount > 0 && ["Discount", -v.discount, "minus"], v.surcharge > 0 && ["Surcharge", v.surcharge], ["Total Taxable Value", v.taxable, "bold"],
    ...taxes.map((t) => [`${t.description} @ ${t.percent ?? 0}%`, t.amount]), v.notesTotal !== 0 && [v.notesTotal > 0 ? "Debit Notes" : "Credit Notes", v.notesTotal], v.roundOff !== 0 && ["Round Off", v.roundOff],
    ["TOTAL", v.total, "big"], v.advance > 0 && ["Less: Advance", -v.advance, "minus"], v.advance > 0 && ["Balance Payable", v.payable, "big"]].filter(Boolean);
  const boxW = 210, rowH = 15;
  const words = `In words: Rupees ${inWords(v.payable)} Only`;
  const notes = v.notes ? `Notes: ${v.notes}` : "";
  const wordsH = high(words, W - boxW - 18, true, 9) + (notes ? high(notes, W - boxW - 18, false, 9) + 6 : 0);
  need(Math.max(totals.length * rowH, wordsH) + 6);
  const tTop = y;
  font(true, 9); doc.text(words, M, tTop + 2, { width: W - boxW - 18 });
  if (notes) { font(false, 9); doc.text(notes, M, doc.y + 6, { width: W - boxW - 18 }); }
  totals.forEach(([label, amount, mode], i) => {
    const top = tTop + i * rowH, big = mode === "big", bold = mode === "bold" || big;
    box(M + W - boxW, top, boxW, rowH, big ? "#f1f5f9" : undefined);
    font(bold, big ? 10 : 9); doc.text(label, M + W - boxW + 6, top + 3.5, { width: boxW * 0.55 });
    doc.text(`${amount < 0 ? "- " : ""}Rs ${inr(Math.abs(amount))}`, M + W - boxW + boxW * 0.45, top + 3.5, { width: boxW * 0.55 - 6, align: "right" });
  });
  y = tTop + Math.max(totals.length * rowH, wordsH) + 10;

  // company, bank, signature
  const bank = c.bank ?? {};
  const facts = (pairs) => pairs.filter(([, t]) => t);
  const cd = facts([["GST No", c.gstin], ["PAN No", c.pan], ["SAC Code", c.sac], ["Note", c.note], ["", v.gstApplicable === false ? RCM_NOTE : ""]]);
  const bd = facts([["Bank Name", bank.name], ["Branch", bank.branch], ["A/C Type", bank.type], ["A/C Name", bank.holder], ["A/C No", bank.number], ["IFSC Code", bank.ifsc]]);
  const colW = (W - 120) / 2;
  const sizeOf = (pairs) => pairs.reduce((t, [, x]) => t + Math.max(11, high(x, colW - 70, false, 8.5)) + 2, 0) + 26;
  const secBoxH = Math.max(sizeOf(cd), sizeOf(bd), 70);
  need(secBoxH + 34);
  const sTop = y;
  box(M, sTop, W, secBoxH); line(M + colW, sTop, M + colW, sTop + secBoxH); line(M + colW * 2, sTop, M + colW * 2, sTop + secBoxH);
  const block = (x, title, pairs) => {
    font(true, 8.5); doc.text(title, x, sTop + 5, { width: colW, align: "center" });
    let yy = sTop + 20;
    for (const [k, t] of pairs) {
      if (!k) { font(true, 8); doc.text(t, x + 6, yy, { width: colW - 12 }); yy += high(t, colW - 12, true, 8) + 2; continue; } // a full-width line (the reverse charge narration)
      font(true, 8.5); doc.text(k, x + 6, yy, { width: 60 }); font(false, 8.5); doc.text(`: ${t}`, x + 66, yy, { width: colW - 72 }); yy += Math.max(11, high(t, colW - 70, false, 8.5)) + 2; }
  };
  block(M, "COMPANY DETAILS", cd); block(M + colW, "BANK DETAILS", bd);
  font(true, 8.5); doc.text("STAMP & SIGNATURE", M + colW * 2, sTop + 5, { width: 120, align: "center" });
  font(false, 8.5); doc.text(`For ${c.name || v.billingName}`, M + colW * 2, sTop + secBoxH - 24, { width: 120, align: "center" }); font(true, 8.5); doc.text("Authorised Signatory", M + colW * 2, doc.y, { width: 120, align: "center" });
  y = sTop + secBoxH;
  box(M, y, W, 18); font(true, 9); doc.text("This is a computer generated tax invoice. Stamp & signature not required.", M, y + 5, { width: W, align: "center" });
}

/** @returns {Promise<Buffer>} the invoice as a PDF file. */
function invoicePdf(v) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: M, info: { Title: `Invoice ${v.invoiceNo}`, Author: v.billingName || "" } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try { draw(doc, v); doc.end(); } catch (e) { reject(e); }
  });
}

module.exports = { invoicePdf, inWords };
