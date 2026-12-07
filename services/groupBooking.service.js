/**
 * Group booking: a group (event) of a customer division with its booking person, and the bookings uploaded for it from an Excel sheet.
 *  1. create    the group (customer, division, group name, event name, booking person)
 *  2. template  an Excel sheet with one row per booking: the same fields as the New Booking screen (guests, trip, addresses and notes)
 *  3. preview   reads an uploaded sheet and checks every row exactly as New Booking would, writing nothing
 *  4. upload    creates a normal booking (own booking number) for each row the user approved, tagged with the group
 * Every row goes through booking.service.create, so the rules (rates, numbering, people masters, history) are the New Booking ones.
 */
const ExcelJS = require("exceljs");
const config = require("../config");
const Booking = require("../models/booking.model");
const Group = require("../models/groupBooking.model");
const BookingService = require("./booking.service");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");

const G = config.groupBooking;
const C = config.booking;
const { str, posInt, fieldsError, today, checkContact } = BookingService;
const groupScope = (req) => scopeFilter(req, "g.company_details_id");
const divisionScope = (req) => scopeFilter(req, "d.company_details_id");
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const SHEET = { bookings: "Bookings", instructions: "Instructions", example: "Example", lists: "Lists" };

// ---- groups --------------------------------------------------------------------------------------------------------------------------
/** POST body: { divisionId, customerId?, groupName, eventName, person: { id?, name, phone, email, externalId } } */
async function create(req) {
  const b = req.body || {};
  const f = {};
  const divisionId = posInt(b.divisionId);
  let division = null;
  if (!divisionId) f.divisionId = "Select the division.";
  else {
    division = await Booking.findDivision(divisionId, divisionScope(req));
    if (!division) f.divisionId = "Unknown division.";
    else if (!division.active) f.divisionId = "This division or its customer is inactive.";
    else if (!division.branchId) f.divisionId = "This division has no branch, so it cannot take bookings.";
    else if (b.customerId && posInt(b.customerId) !== division.customerId) f.customerId = "This division does not belong to the selected customer.";
  }
  const groupName = str(b.groupName), eventName = str(b.eventName);
  if (!groupName) f.groupName = "Enter the group name.";
  else if (groupName.length > G.maxLength.groupName) f.groupName = `The group name must be at most ${G.maxLength.groupName} characters.`;
  else if (division && (await Group.nameTaken(division.id, groupName))) f.groupName = "This division already has a group with this name.";
  if (!eventName) f.eventName = "Enter the event name.";
  else if (eventName.length > G.maxLength.eventName) f.eventName = `The event name must be at most ${G.maxLength.eventName} characters.`;
  const saved = division && posInt(b.person?.id) ? await Booking.personById(division.id, posInt(b.person.id)) : null;
  const person = checkContact(b.person, "person", f, { nameMax: C.maxLength.personName, phoneRequired: true, saved });
  if (Object.keys(f).length) throw fieldsError(f);

  const id = await withTransaction(async (tx) => {
    const personId = await BookingService.personMasterId(division, person, saved, tx);
    const groupId = await Group.insert({ branchId: division.branchId, customerId: division.customerId, divisionId: division.id, groupName, eventName, personId, person, today: today(), employeeId: employeeOf(req) }, tx);
    await Group.insertActivity(groupId, G.activity.created, employeeOf(req), tx);
    return groupId;
  });
  return { id };
}

async function visible(req, id) {
  const g = await Group.findOne(id, groupScope(req));
  if (!g) throw new AppError(404, "NOT_FOUND", "Group not found.");
  return g;
}
const list = async (req) => ({ groups: await Group.list(groupScope(req), str(req.query.q).slice(0, 100), G.listLimit) });
const get = (req, id) => visible(req, id);

// ---- the sheet's columns -------------------------------------------------------------------------------------------------------------
/** key = the field of the New Booking request it fills; `kind` says how a cell is read. */
function columns() {
  const cols = [];
  for (let i = 0; i < G.guestSlots; i++) {
    const n = i + 1;
    cols.push({ key: `guests.${i}.name`, header: `Guest ${n} Name`, required: i === 0, width: 24, kind: "text", note: i === 0 ? "Required. The name of the guest." : "Another guest of the same booking (optional)." });
    cols.push({ key: `guests.${i}.phone`, header: `Guest ${n} Phone`, width: 16, kind: "phone", note: `${C.phoneDigits.min}-${C.phoneDigits.max} digits, numbers only.` });
    cols.push({ key: `guests.${i}.email`, header: `Guest ${n} Email`, width: 26, kind: "text", note: "Optional." });
    cols.push({ key: `guests.${i}.externalId`, header: `Guest ${n} ID`, width: 14, kind: "text", note: "Optional: employee no., ticket no. ..." });
  }
  cols.push(
    { key: "startDate", header: "Start Date", required: true, width: 14, kind: "date", note: "Required. dd-mm-yyyy." },
    { key: "endDate", header: "End Date", required: true, width: 14, kind: "date", note: "Required. dd-mm-yyyy. A Local duty is saved as one booking per day." },
    { key: "reportingTimeId", header: "Reporting Time", required: true, width: 14, kind: "time", list: "reportingTimes", note: "Required. Pick from the list (HH:MM)." },
    { key: "dropTimeId", header: "Estimated Drop Time", width: 18, kind: "time", list: "dropTimes", note: `Optional. Pick from the list; left empty = ${C.defaultDropTime}.` },
    { key: "garageBeforeId", header: "Start From Garage Before", required: true, width: 22, kind: "choice", list: "garageTimes", note: "Required. Pick from the list." },
    { key: "cityId", header: "City", required: true, width: 18, kind: "choice", list: "cities", note: "Required. Pick from the list." },
    { key: "vehicleTypeId", header: "Vehicle Type", required: true, width: 18, kind: "choice", list: "vehicleTypes", note: "Required. Pick from the list." },
    { key: "dutyTypeId", header: "Duty Type", required: true, width: 24, kind: "choice", list: "dutyTypes", note: "Required. Pick from the list." },
    { key: "billTo", header: "Bill To", width: 20, kind: "choice", list: "billTo", note: `Optional. Pick from the list; left empty = ${C.billTo[0].label}.` },
    { key: "bookingType", header: "Booking Type", width: 22, kind: "choice", list: "bookingTypes", note: `Optional. Pick from the list; left empty = ${C.bookingTypes[0].label}.` },
    { key: "reportingAddress", header: "Reporting Address", width: 40, kind: "text", note: "Optional." },
    { key: "dropAddress", header: "Drop Address", width: 40, kind: "text", note: "Optional." },
    { key: "flightTrainNumber", header: "Flight / Train Number", width: 20, kind: "text", note: "Optional." },
    { key: "labelIds", header: "Labels", width: 24, kind: "labels", note: "Optional. Label names from the list, separated by commas." },
    { key: "remarks", header: "Customer Remarks", width: 30, kind: "text", note: "Optional." },
    { key: "operatorNotes", header: "JK Travels Remarks", width: 30, kind: "text", note: "Optional." },
  );
  return cols;
}
const headerOf = (key) => columns().find((c) => c.key === key)?.header ?? key;
/** "guests.1.phone" / "startDate" -> the sheet column it came from. */
const columnName = (key) => (key.startsWith("others.") ? key : headerOf(key));

/** The lists the sheet offers, as plain label arrays (and id lookups for reading it back). */
async function lookupLists() {
  const L = await Booking.lookups();
  return {
    ...L,
    billTo: C.billTo.map((x) => ({ id: x.value, label: x.label })),
    bookingTypes: C.bookingTypes.map((x) => ({ id: x.value, label: x.label })),
  };
}

// ---- the template --------------------------------------------------------------------------------------------------------------------
const BLUE = "FF14308F";
async function template(req, id) {
  const g = await visible(req, id);
  const L = await lookupLists();
  const cols = columns();
  const wb = new ExcelJS.Workbook();
  wb.creator = "JK Travels";
  const ws = wb.addWorksheet(SHEET.bookings, { views: [{ state: "frozen", ySplit: 1 }] });
  const info = wb.addWorksheet(SHEET.instructions);
  const ex = wb.addWorksheet(SHEET.example);
  const lists = wb.addWorksheet(SHEET.lists);

  // Lists: one column per list (the dropdowns of the Bookings sheet point here)
  const listKeys = [...new Set(cols.filter((c) => c.list).map((c) => c.list))];
  const listCol = {};
  listKeys.forEach((k, i) => {
    listCol[k] = i + 1;
    lists.getCell(1, i + 1).value = { reportingTimes: "Reporting Time", dropTimes: "Estimated Drop Time", garageTimes: "Start From Garage Before", cities: "City", vehicleTypes: "Vehicle Type", dutyTypes: "Duty Type", billTo: "Bill To", bookingTypes: "Booking Type" }[k];
    lists.getCell(1, i + 1).font = { bold: true };
    lists.getColumn(i + 1).width = 26;
    L[k].forEach((x, r) => { lists.getCell(r + 2, i + 1).value = x.label; });
  });
  lists.getCell(1, listKeys.length + 2).value = "Labels";
  lists.getCell(1, listKeys.length + 2).font = { bold: true };
  lists.getColumn(listKeys.length + 2).width = 26;
  L.labels.forEach((x, r) => { lists.getCell(r + 2, listKeys.length + 2).value = x.label; });
  const colLetter = (n) => ws.getColumn(n).letter;

  // Bookings: header + validations for every booking row
  cols.forEach((c, i) => {
    const cell = ws.getCell(1, i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.required ? "FFB42318" : BLUE } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.note = c.note;
    ws.getColumn(i + 1).width = c.width;
    if (c.kind === "date") ws.getColumn(i + 1).numFmt = "dd-mm-yyyy";
    if (c.kind === "phone") ws.getColumn(i + 1).numFmt = "@";
  });
  ws.getRow(1).height = 32;
  for (let r = 2; r <= G.maxRows + 1; r++) {
    cols.forEach((c, i) => {
      if (c.list) {
        const n = L[c.list].length;
        ws.getCell(r, i + 1).dataValidation = { type: "list", allowBlank: true, formulae: [`${SHEET.lists}!$${lists.getColumn(listCol[c.list]).letter}$2:$${lists.getColumn(listCol[c.list]).letter}$${n + 1}`], showErrorMessage: true, errorTitle: c.header, error: "Pick a value from the list." };
      } else if (c.kind === "date") {
        ws.getCell(r, i + 1).dataValidation = { type: "date", operator: "greaterThan", allowBlank: true, formulae: [new Date(Date.UTC(2000, 0, 1))], showErrorMessage: true, errorTitle: c.header, error: "Enter a date as dd-mm-yyyy." };
      }
    });
  }

  // Instructions
  info.getColumn(1).width = 30; info.getColumn(2).width = 14; info.getColumn(3).width = 90;
  info.getCell("A1").value = "Group booking sheet"; info.getCell("A1").font = { bold: true, size: 14, color: { argb: BLUE } };
  const facts = [["Group", g.groupName], ["Event", g.eventName], ["Customer", g.customer], ["Division", g.division], ["Booking person", [g.personName, g.personPhone].filter(Boolean).join(" · ")]];
  facts.forEach(([k, v], i) => { info.getCell(i + 3, 1).value = k; info.getCell(i + 3, 1).font = { bold: true }; info.getCell(i + 3, 2).value = v; });
  let row = facts.length + 4;
  info.getCell(row, 1).value = "How to fill the sheet"; info.getCell(row, 1).font = { bold: true, size: 12, color: { argb: BLUE } }; row++;
  [`Fill the "${SHEET.bookings}" sheet: one row for each booking. The "${SHEET.example}" sheet shows a filled row.`,
    "Red column headings are required; blue ones are optional.",
    "Pick City, Vehicle Type, Duty Type, times and the other list fields from the dropdown (the values are on the Lists sheet).",
    `Up to ${G.guestSlots} guests can be given for one booking. At most ${G.maxRows} rows are read in one upload.`,
    "The rate of every booking is taken from the division's rate agreement on its start date.",
    "Nothing is saved when you upload: you first see every row and choose which ones to save."].forEach((t) => { info.getCell(row, 1).value = "•"; info.getCell(row, 1).alignment = { horizontal: "right" }; info.getCell(row, 3).value = t; row++; });
  row++;
  ["Column", "Required", "What to enter"].forEach((h, i) => { const c = info.getCell(row, i + 1); c.value = h; c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } }; });
  row++;
  cols.forEach((c) => { info.getCell(row, 1).value = c.header; info.getCell(row, 2).value = c.required ? "Yes" : "No"; info.getCell(row, 3).value = c.note; row++; });

  // Example: one filled row
  cols.forEach((c, i) => { const cell = ex.getCell(1, i + 1); cell.value = c.header; cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.required ? "FFB42318" : BLUE } }; ex.getColumn(i + 1).width = c.width; });
  const first = (k) => L[k][0]?.label ?? "";
  const sample = { "guests.0.name": "Mr. Sample Guest", "guests.0.phone": "9800000000", "guests.0.email": "guest@example.com", "guests.0.externalId": "EMP001", startDate: "15-01-2027", endDate: "15-01-2027", reportingTimeId: "09:00", dropTimeId: C.defaultDropTime, garageBeforeId: first("garageTimes"), cityId: first("cities"), vehicleTypeId: first("vehicleTypes"), dutyTypeId: first("dutyTypes"), billTo: C.billTo[0].label, bookingType: C.bookingTypes[0].label, reportingAddress: "Hotel Example, Park Street", dropAddress: "Airport", flightTrainNumber: "AI 123", labelIds: "", remarks: "Sample remarks" };
  cols.forEach((c, i) => { if (sample[c.key] !== undefined) ex.getCell(2, i + 1).value = sample[c.key]; });
  ex.getCell(4, 1).value = "This is only an example. Do not upload this sheet's rows; fill the Bookings sheet."; ex.getCell(4, 1).font = { italic: true, color: { argb: "FFB42318" } };

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const safe = g.groupName.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "group";
  return { buffer, fileName: `group_booking_${safe}.xlsx` };
}

// ---- reading a sheet ------------------------------------------------------------------------------------------------------------------
/** Any cell value -> trimmed text. */
function cellText(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join("").trim();
    if ("result" in v) return cellText(v.result);
    if ("text" in v) return cellText(v.text);
  }
  return String(v).trim();
}
const pad = (n) => String(n).padStart(2, "0");
/** A date cell: a real date, an Excel serial number, or text like 15-01-2027 / 15/01/2027 / 2027-01-15. "" when empty, null when unreadable. */
function readDate(v) {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 86400000)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
  const t = cellText(v);
  if (!t) return "";
  let m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : null;
}
/** A time cell: a real time / Excel fraction of a day, or text like 9:00 / 09:00. "" when empty, null when unreadable. */
function readTime(v) {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === "number" && v >= 0 && v < 1) { const mins = Math.round(v * 1440); return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`; }
  const m = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(cellText(v));
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${pad(m[1])}:${m[2]}` : null;
}
const digits = (v) => cellText(v).replace(/\D/g, "");

/** Rows of the Bookings sheet as [{ rowNo, cells: { key: rawValue } }], found by heading (the column order does not matter). */
async function readSheet(buffer) {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { throw badRequest("BAD_SHEET", "This file could not be read as an Excel (.xlsx) sheet."); }
  const ws = wb.getWorksheet(SHEET.bookings) ?? wb.worksheets[0];
  if (!ws) throw badRequest("BAD_SHEET", "The file has no sheets.");
  const cols = columns();
  const byHeader = new Map(cols.map((c) => [c.header.toLowerCase(), c]));
  const at = new Map(); // column number -> column
  ws.getRow(1).eachCell((cell, n) => { const c = byHeader.get(cellText(cell.value).toLowerCase().replace(/\s*\*$/, "")); if (c) at.set(n, c); });
  const missing = cols.filter((c) => c.required && ![...at.values()].includes(c)).map((c) => c.header);
  if (missing.length) throw badRequest("BAD_SHEET", `The sheet does not have the column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Use the downloaded template.`);
  const rows = [];
  ws.eachRow((row, rowNo) => {
    if (rowNo === 1) return;
    const cells = {};
    let any = false;
    for (const [n, c] of at) {
      const v = row.getCell(n).value;
      cells[c.key] = v;
      if (cellText(v)) any = true;
    }
    if (any) rows.push({ rowNo, cells });
  });
  return rows;
}

/** One sheet row -> the New Booking request (ids looked up from the labels) and the problems found while doing so. */
function toPayload(cells, L) {
  const problems = {};
  const find = (list, text) => { const t = text.toLowerCase(); return L[list].find((x) => String(x.label).toLowerCase() === t); };
  const guests = [];
  for (let i = 0; i < G.guestSlots; i++) {
    const g = { name: cellText(cells[`guests.${i}.name`]), phone: digits(cells[`guests.${i}.phone`]), email: cellText(cells[`guests.${i}.email`]), externalId: cellText(cells[`guests.${i}.externalId`]) };
    if (g.name || g.phone || g.email || g.externalId) guests.push(g);
  }
  const p = { guests };
  for (const c of columns()) {
    if (c.key.startsWith("guests.")) continue;
    const raw = cells[c.key];
    if (c.kind === "date") { const d = readDate(raw); if (d === null) problems[c.key] = "Enter the date as dd-mm-yyyy."; else p[c.key] = d; }
    else if (c.kind === "time") {
      const t = readTime(raw);
      if (t === null) problems[c.key] = "Enter the time as HH:MM.";
      else if (!t) p[c.key] = c.key === "dropTimeId" ? L.dropTimes.find((x) => x.label === C.defaultDropTime)?.id ?? "" : "";
      else { const hit = L[c.list].find((x) => x.label === t); if (hit) p[c.key] = hit.id; else problems[c.key] = `${t} is not in the list.`; }
    } else if (c.kind === "choice") {
      const t = cellText(raw);
      if (!t) p[c.key] = c.key === "billTo" ? C.billTo[0].value : c.key === "bookingType" ? C.bookingTypes[0].value : "";
      else {
        const hit = find(c.list, t) ?? (c.key === "garageBeforeId" ? L.garageTimes.find((x) => String(parseInt(x.label, 10)) === t) : null) ?? (c.key === "billTo" || c.key === "bookingType" ? L[c.list].find((x) => x.id === t) : null);
        if (hit) p[c.key] = hit.id; else problems[c.key] = `"${t}" is not in the list.`;
      }
    } else if (c.kind === "labels") {
      const names = cellText(raw).split(",").map((x) => x.trim()).filter(Boolean);
      const ids = [];
      for (const n of names) { const hit = find("labels", n); if (hit) ids.push(hit.id); else problems[c.key] = `The label "${n}" is not in the list.`; }
      p.labelIds = ids;
    } else p[c.key] = cellText(raw);
  }
  p.dispatchCityId = p.cityId; // the dispatch centre is the booking city, as on the New Booking screen
  return { payload: p, problems };
}

/** The request New Booking gets for one row: the group fixes the customer, division and booking person. */
const BOOKING_FIELDS = ["guests", "startDate", "endDate", "reportingTimeId", "dropTimeId", "garageBeforeId", "cityId", "vehicleTypeId", "dutyTypeId", "billTo", "bookingType", "reportingAddress", "dropAddress", "flightTrainNumber", "labelIds", "remarks", "operatorNotes", "dispatchCityId"];
function bookingRequest(req, g, payload) {
  const body = {};
  for (const k of BOOKING_FIELDS) if (payload?.[k] !== undefined) body[k] = payload[k];
  body.divisionId = g.divisionId; body.customerId = g.customerId;
  body.person = { id: g.personId, name: g.personName, phone: g.personPhone, email: g.personEmail, externalId: g.personExternalId };
  return { body, auth: req.auth };
}
/** problems object ({ "guests.0.name": "..." }) -> readable lines naming the sheet column. */
const lines = (problems) => Object.entries(problems).map(([k, m]) => `${columnName(k)}: ${m}`);

async function checkRow(req, g, payload, problems) {
  const found = { ...problems };
  if (!Object.keys(found).length) {
    try { return { ...(await BookingService.create(bookingRequest(req, g, payload), { groupId: g.id, dryRun: true, allowMissingRate: true })), problems: {} }; }
    catch (err) { if (err instanceof AppError && err.extra?.fields) Object.assign(found, err.extra.fields); else throw err; }
  }
  return { problems: found };
}

/** POST /:id/preview (the xlsx in req.file): every row checked like New Booking would, nothing saved. */
async function preview(req, id) {
  const g = await visible(req, id);
  if (!req.file?.buffer) throw fieldsError({ file: "Choose the Excel sheet to upload." });
  const sheet = await readSheet(req.file.buffer);
  if (!sheet.length) throw fieldsError({ file: "The sheet has no booking rows." });
  if (sheet.length > G.maxRows) throw fieldsError({ file: `The sheet has ${sheet.length} rows; at most ${G.maxRows} can be uploaded at a time.` });
  const L = await lookupLists();
  const label = (list, id2) => L[list].find((x) => String(x.id) === String(id2))?.label ?? "";
  const rows = [];
  for (const r of sheet) {
    const { payload, problems } = toPayload(r.cells, L);
    const out = await checkRow(req, g, payload, problems);
    rows.push({
      rowNo: r.rowNo, ok: !Object.keys(out.problems).length, problems: lines(out.problems), payload,
      bookings: out.bookings ?? [], price: out.price ?? null, warnings: out.warnings ?? [],
      summary: {
        guests: payload.guests.map((x) => x.name).filter(Boolean).join(", "), startDate: payload.startDate || "", endDate: payload.endDate || "", reportingTime: label("reportingTimes", payload.reportingTimeId),
        city: label("cities", payload.cityId), vehicleType: label("vehicleTypes", payload.vehicleTypeId), dutyType: label("dutyTypes", payload.dutyTypeId),
        reportingAddress: payload.reportingAddress || "", dropAddress: payload.dropAddress || "", remarks: payload.remarks || "",
      },
    });
  }
  return { group: g, rows, valid: rows.filter((x) => x.ok).length };
}

/** POST /:id/upload { rows: [{ rowNo, payload }] }: the approved rows become bookings of the group, each in its own transaction. */
async function upload(req, id) {
  const g = await visible(req, id);
  const chosen = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!chosen.length) throw fieldsError({ rows: "Select at least one row to upload." });
  if (chosen.length > G.maxRows) throw fieldsError({ rows: `At most ${G.maxRows} rows can be uploaded at a time.` });
  const created = [], failed = [];
  for (const r of chosen) {
    const rowNo = posInt(r?.rowNo);
    try {
      const out = await BookingService.create(bookingRequest(req, g, r?.payload), { groupId: g.id, allowMissingRate: true });
      created.push({ rowNo, bookings: out.bookings });
    } catch (err) {
      if (err instanceof AppError && err.extra?.fields) failed.push({ rowNo, problems: lines(err.extra.fields) });
      else throw err;
    }
  }
  if (created.length) {
    const count = created.reduce((n, c) => n + c.bookings.length, 0);
    await withTransaction(async (tx) => {
      await Group.refreshDates(g.id, tx);
      await Group.insertActivity(g.id, `${G.activity.uploaded} ${count} booking${count === 1 ? "" : "s"} from ${created.length} row${created.length === 1 ? "" : "s"}`, employeeOf(req), tx);
    });
  }
  return { created, failed };
}

module.exports = { create, list, get, template, preview, upload, readDate, readTime, columns };
