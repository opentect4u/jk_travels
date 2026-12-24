/**
 * The taxes of a sales invoice follow the bill-to address of the customer division:
 *  - "GST applicable" = No (or no address): nothing is taxable, no tax rows, the invoice carries the reverse charge narration;
 *  - Yes + state West Bengal (the home state): CGST + SGST;
 *  - Yes + any other state: IGST.
 * `config` = config.salesInvoice (homeState, gstPresets).
 */
const norm = (s) => String(s ?? "").trim().toLowerCase();

function taxPlan(address, config) {
  const applicable = Boolean(address) && String(address.gstApplicable) === "1";
  if (!applicable) return { applicable: false, taxes: [] };
  const home = norm(address.state) === norm(config.homeState);
  const preset = config.gstPresets.find((p) => p.key === (home ? "gst" : "igst"));
  return { applicable: true, taxes: preset ? preset.taxes : [] };
}

const RCM_NOTE = "This Invoice is under reverse charge mechanism. Recipient of the Service will pay the amount under RCM.";

module.exports = { taxPlan, RCM_NOTE };
