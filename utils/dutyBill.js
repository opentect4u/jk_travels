/**
 * The bill of a duty slip as the user may correct it ("Get Price Edit"): every line is a count x a rate, plus the parking / toll / other billing items,
 * "add extra amount" and "less / discount". Shared by sales and purchase. The server works the amounts out again from the counts and rates it is sent.
 */
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** key, label, unit, whether the rate may have decimals (the saved columns hold whole numbers, except the extra km rate). */
const LINES = [
  ["basic", "Basic Rate", "day(s)"], ["extraKm", "Extra KM", "km", true], ["extraHr", "Extra Hour", "hr"], ["overTime", "Over Time", ""],
  ["outstation", "Outstation Allowance", "day(s)"], ["overnight", "Outstation Overnight Allowance", "day(s)"], ["sunday", "Sunday Allowance", "day(s)"],
  ["early", "Early Start Allowance", "day"], ["night", "Night Allowance", "night(s)"], ["extraDuty", "Extra Duty Allowance", ""], ["driverDaily", "Driver Daily Allowance", "day(s)"],
];

/** The calculated bill -> the editable lines to begin with. `r` = the rates used (for the lines the calculation does not count). */
function startLines(c, r) {
  const of = {
    basic: { n: c.usageDay, rate: c.basicRate }, extraKm: { n: Math.round(c.extraKm), rate: c.extraKmRate }, extraHr: { hr: c.extraHr.hr, min: c.extraHr.min, rate: c.extraHrRate },
    overTime: { n: 0, rate: Number(r.overTimePerHour) || 0 }, outstation: { n: c.outstationDays, rate: c.outstationRate }, overnight: { n: c.overnightDays, rate: c.overnightRate },
    sunday: { n: c.sundays, rate: c.sundayRate }, early: { n: c.earlyCount, rate: c.earlyRate }, night: { n: c.nightCount, rate: c.nightRate },
    extraDuty: { n: 0, rate: Number(r.extraDutyAllowance) || 0 }, driverDaily: { n: c.driverDailyDays, rate: c.driverDailyRate },
  };
  return LINES.map(([key, label, unit]) => ({ key, label, unit, ...of[key] }));
}

/**
 * Read the typed lines (raw = the JSON text or object { lines: { key: { n, rate, hr, min } }, addValue, discount }).
 * Returns { errors } or { lines (with amount), subtotal, addValue, discount, total } where `fixed` = { parking, toll, others } are added to the subtotal.
 */
function read(raw, fixed, max) {
  let body = raw;
  if (typeof raw === "string") { try { body = JSON.parse(raw); } catch { return { errors: { override: "The bill could not be read." } }; } }
  const errors = {};
  const num = (v, key, { whole = true } = {}) => {
    const n = Number(v ?? 0);
    if (!Number.isFinite(n) || n < 0 || n > max || (whole ? !Number.isInteger(n) : Math.round(n * 100) / 100 !== n)) { errors[key] = whole ? `Enter a whole number from 0 to ${max}.` : `Enter a number from 0 to ${max} (at most 2 decimals).`; return 0; }
    return n;
  };
  const out = {};
  let subtotal = 0;
  for (const [key, , , decimals] of LINES) {
    const l = body?.lines?.[key] ?? {};
    const rate = num(l.rate, `override.${key}`, { whole: !decimals });
    let n, amount;
    if (key === "extraHr") {
      const hr = num(l.hr, `override.${key}`), min = num(l.min, `override.${key}`);
      if (min > 59) errors[`override.${key}`] = "Minutes must be 0 to 59.";
      n = hr + min / 60; amount = round2(n * rate); out[key] = { hr, min, rate, n, amount };
    } else { n = num(l.n, `override.${key}`); amount = round2(n * rate); out[key] = { n, rate, amount }; }
    subtotal += amount;
  }
  const addValue = num(body?.addValue, "override.addValue", { whole: false }), discount = num(body?.discount, "override.discount", { whole: false });
  if (Object.keys(errors).length) return { errors };
  subtotal = round2(subtotal + (fixed.parking || 0) + (fixed.toll || 0) + (fixed.others || 0));
  const total = round2(subtotal + addValue - discount);
  if (total < 0) return { errors: { "override.discount": "The discount cannot be more than the bill." } };
  return { lines: out, subtotal, addValue, discount, total };
}

/** The corrected bill in the shape of the calculation (utils/dutyCalc.js), so the save can use either. */
const asCalc = (o) => ({
  usageDay: o.lines.basic.n, basicRate: o.lines.basic.rate, extraKm: o.lines.extraKm.n, extraKmRate: o.lines.extraKm.rate, extraHrHours: o.lines.extraHr.n, extraHrRate: o.lines.extraHr.rate,
  outstationDays: o.lines.outstation.n, outstationRate: o.lines.outstation.rate, overnightRate: o.lines.overnight.rate, sundays: o.lines.sunday.n, sundayRate: o.lines.sunday.rate,
  earlyCount: o.lines.early.n, earlyRate: o.lines.early.rate, nightCount: o.lines.night.n, nightRate: o.lines.night.rate, driverDailyRate: o.lines.driverDaily.rate,
  total: o.total,
});

module.exports = { startLines, read, asCalc };
