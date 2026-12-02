/**
 * The supplier's single address (part of the supplier form: its fields arrive as `addr_*`, the GST certificate as the `gstAttach` file).
 * GST details only count while "GST applicable" is Yes; TDS % only while TDS is Yes. `prepare` validates, `apply` writes inside the supplier's transaction.
 */
const config = require("../config");
const Address = require("../models/supplierAddress.model");
const { badRequest } = require("../utils/errors");
const { stores } = require("../middleware/uploadSupplierAddressFiles");

const A = config.supplierAddress;
const store = stores.gstAttach;
const panStore = stores.panAttach;
const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const flag = (v) => v === "1" || v === "true" || v === true;
const tri = (v) => (v === undefined || v === null || v === "" ? undefined : flag(v));
const percent = (v) => (/^\d{1,2}$/.test(str(v)) && Number(v) <= A.maxPercent ? Number(v) : null);
const PREFIX = "addr_";

/** Returns { data, fields }: `fields` = errors keyed `addr_<field>` (empty when valid). `existing` = the saved address (unchanged legacy values are not re-checked). */
async function validate(body, existing, supplierId = 0) {
  const b = {};
  for (const k of ["stateId", "cityId", "billingAddress", "gstApplicable", "gstNo", "gstPer", "panNo", "tds", "tdsPer", "removeGstAttach", "removePanAttach"]) b[k] = body?.[PREFIX + k];
  const f = {};
  const same = (key, value) => Boolean(existing) && String(existing[key] ?? "") === value;

  const stateId = Number.parseInt(b.stateId, 10), cityId = Number.parseInt(b.cityId, 10);
  const placeSame = existing && existing.stateId === stateId && existing.cityId === cityId; // an unchanged place is not re-checked
  if (!Number.isInteger(stateId) || stateId <= 0) f.stateId = "Select the state.";
  else if (!placeSame && !(await Address.stateExists(stateId))) f.stateId = "Unknown state.";
  if (!Number.isInteger(cityId) || cityId <= 0) f.cityId = "Select the city.";
  else if (!f.stateId && !placeSame && !(await Address.cityInState(cityId, stateId))) f.cityId = "This city is not in the selected state.";

  const billingAddress = str(b.billingAddress);
  if (!billingAddress) f.billingAddress = "Billing address is required.";
  else if (billingAddress.length > A.maxLength.address) f.billingAddress = `Billing address must be at most ${A.maxLength.address} characters.`;

  const gstApplicable = tri(b.gstApplicable);
  if (gstApplicable === undefined) f.gstApplicable = "Choose whether GST applies.";
  let gstNo = "", gstPer = 0;
  if (gstApplicable) {
    gstNo = str(b.gstNo).toUpperCase();
    if (!gstNo) f.gstNo = "Enter the GST number.";
    else if (!same("gstNo", gstNo) && !GST.test(gstNo)) f.gstNo = "Enter a valid 15-character GST number.";
    else if (!same("gstNo", gstNo)) {
      // one GST number belongs to ONE supplier (legacy duplicates stay editable: only a new / changed number is checked)
      const owner = await Address.gstOwner(gstNo, supplierId);
      if (owner) f.gstNo = `This GST number is already used by supplier "${owner.supplier}" (address in ${owner.city}).`;
    }
    gstPer = percent(b.gstPer ?? 0);
    if (gstPer === null) f.gstPer = `GST % must be a whole number from 0 to ${A.maxPercent}.`;
  }

  const panNo = str(b.panNo).toUpperCase();
  if (panNo && !same("panNo", panNo) && !PAN.test(panNo)) f.panNo = "Enter a valid 10-character PAN (e.g. ABCDE1234F).";

  const tds = tri(b.tds);
  if (tds === undefined) f.tds = "Choose whether TDS applies.";
  let tdsPer = 0;
  if (tds) {
    tdsPer = percent(b.tdsPer);
    if (tdsPer === null || (tdsPer === 0 && !(existing && existing.tdsPer === 0))) f.tdsPer = `TDS % must be a whole number from 1 to ${A.maxPercent}.`;
  }

  const fields = Object.fromEntries(Object.entries(f).map(([k, v]) => [PREFIX + k, v]));
  return { data: { stateId, cityId, billingAddress, gstApplicable, gstNo, gstPer, panNo, tds, tdsPer }, removeFile: flag(b.removeGstAttach), removePanFile: flag(b.removePanAttach), fields };
}

/** Validates the address part of a supplier request. Returns { ...validated, file } or { fields } to be merged with the supplier's errors. */
async function prepare(req, existing, supplierId = 0) {
  const file = req.files?.gstAttach?.[0]?.filename;
  const panFile = req.files?.panAttach?.[0]?.filename;
  const r = await validate(req.body, existing, supplierId);
  if (file && !(await store.hasValidSignature(file))) r.fields[`${PREFIX}gstAttach`] = "This file is not a valid PDF/image.";
  if (panFile && !(await panStore.hasValidSignature(panFile))) r.fields[`${PREFIX}panAttach`] = "This file is not a valid PDF/image.";
  return { ...r, file, panFile };
}

/** The files a request uploaded: [GST certificate, PAN card] (to delete again when the save fails). */
const uploadsOf = (req) => [req.files?.gstAttach?.[0]?.filename, req.files?.panAttach?.[0]?.filename];

/**
 * Writes the address inside the supplier's transaction. Returns what to delete from disk once the transaction has committed:
 * { drop: [files no longer needed] } (the caller deletes `prepared.file` itself when the whole save fails).
 */
async function apply(supplierId, prepared, existing, tx) {
  const { data, file, removeFile, panFile, removePanFile } = prepared;
  if (!existing) {
    await Address.insert(supplierId, data, data.gstApplicable ? (file ?? "") : "", panFile ?? "", tx);
    return { drop: data.gstApplicable ? [] : [file], dropPan: [] };
  }
  const next = file ?? (removeFile ? "" : undefined); // undefined = keep, "" = remove, a name = replace
  const applied = data.gstApplicable ? next : undefined; // a certificate only changes while GST applies
  const nextPan = panFile ?? (removePanFile ? "" : undefined); // the PAN card is independent of the GST switch
  await Address.update(supplierId, existing.id, data, applied, nextPan, tx);
  return {
    drop: [...(applied !== undefined ? [existing._file] : []), ...(file && applied === undefined ? [file] : [])],
    dropPan: nextPan !== undefined ? [existing._panFile] : [],
  };
}

/** Delete files from disk: GST certificates and PAN cards. */
const cleanup = (files, panFiles = []) => Promise.all([store.removeFiles(...files.filter(Boolean)), panStore.removeFiles(...panFiles.filter(Boolean))]);

module.exports = { prepare, apply, cleanup, uploadsOf, PREFIX };
