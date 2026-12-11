/**
 * The purchase value of a closed duty: what is owed to the supplier for the trip as it really ran.
 * A port of the old app's purchase "Get Price" panel (purchase_duty_close_calculation_panel_details). It is NOT the sales calculation: the old purchase panel has no
 * last-day-wave, measures the extra km / hours against ONE minimum (not the minimum of every day), and gives the outstation allowances for every day of the trip.
 *
 * Billing pattern  1 = Pan India type, 2 = Kolkata type.      Duty category  1 = Local, 2 = Outstation.
 *   Pan India  local        extra km AND extra hours are billed
 *   Pan India  outstation   only extra km is billed (every day of the trip is a billing day)
 *   Kolkata    local / outstation   only the larger of extra km and extra hours is billed (equal -> hours); an outstation trip is one package (1 day of basic rate)
 */
const { usageDays, usageHours, hoursAndMinutes, sundaysBetween } = require("./dutyCalc");

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const at = (date, time) => new Date(`${date}T${time.length === 5 ? `${time}:00` : time}Z`);

/**
 * `i` = { pattern, category, startDate, endDate, startTime, endTime, usageDay (calendar days), usageHours, usageKm,
 *         rates: { basicRate, minHr, minKm, extraHrRate, extraKmRate, outstationAllowance, outstationOvernightAllowance, sundayAllowance, earlyStartAllowance, earlyStartTime,
 *                  nightAllowance, nightAllowanceTime, driverDailyAllowance },
 *         parking, toll, others, salesValue }
 */
function calculate(i) {
  const r = i.rates;
  const local = i.category === 1;
  const kolkata = i.pattern === 2;
  const days1 = i.usageDay;

  // allowance days: a local duty has none, an outstation duty one per calendar day (both the outstation and the overnight allowance)
  const outstationDays = local ? 0 : days1;
  const osAllowance = local ? 0 : num(r.outstationAllowance), osOvernight = local ? 0 : num(r.outstationOvernightAllowance);
  const checkDays = local ? 1 : days1; // the day count the extra km / hour tests use
  let usageDay = local || kolkata ? 1 : days1; // days billed at the basic rate

  // extra km / hours: tested against the minimum of every day, measured against ONE minimum (as the old panel does)
  let extraKm = 0, kmRate = 0, extraHr = 0, hrRate = 0;
  if (num(i.usageKm) - num(r.minKm) * checkDays > 0) { extraKm = num(i.usageKm) - num(r.minKm); kmRate = num(r.extraKmRate); }
  if (i.usageHours - num(r.minHr) * checkDays > 0) { extraHr = i.usageHours - num(r.minHr); hrRate = num(r.extraHrRate); }
  if (!local && !kolkata) { extraHr = 0; hrRate = 0; } // Pan India outstation: no extra hours

  // Kolkata: the larger one is billed, equal -> hours
  let kmAmount = extraKm * kmRate, hrAmount = extraHr * hrRate;
  if (kolkata) { if (kmAmount > hrAmount) hrAmount = 0; else kmAmount = 0; }

  // night allowance: only a local duty, when it ends after the night time of its first day
  let nightCount = 0;
  if (local && r.nightAllowanceTime && i.endTime && at(i.startDate, r.nightAllowanceTime) < at(i.endDate, i.endTime)) nightCount = 1;

  const sundays = sundaysBetween(i.startDate, i.endDate);
  const sundayRate = sundays > 0 ? num(r.sundayAllowance) : 0;
  const earlyCount = r.earlyStartTime && at(i.startDate, r.earlyStartTime) > at(i.startDate, i.startTime) ? 1 : 0;

  const basic = num(r.basicRate) * usageDay;
  const lines = {
    usageDay, basicRate: num(r.basicRate), basic,
    extraKm, extraKmRate: kmRate, extraKmAmount: round2(kmAmount),
    extraHr: hoursAndMinutes(extraHr), extraHrRate: hrRate, extraHrAmount: round2(hrAmount),
    outstationDays, outstationRate: osAllowance, outstationAmount: round2(osAllowance * outstationDays),
    overnightDays: outstationDays, overnightRate: osOvernight, overnightAmount: round2(osOvernight * outstationDays),
    sundays, sundayRate, sundayAmount: round2(sundayRate * sundays),
    earlyCount, earlyRate: num(r.earlyStartAllowance), earlyAmount: round2(num(r.earlyStartAllowance) * earlyCount),
    nightCount, nightRate: num(r.nightAllowance), nightAmount: round2(num(r.nightAllowance) * nightCount),
    driverDailyDays: usageDay, driverDailyRate: num(r.driverDailyAllowance), driverDailyAmount: round2(num(r.driverDailyAllowance) * usageDay),
    parking: num(i.parking), toll: num(i.toll), others: num(i.others),
  };
  const carAmount = round2(basic + kmAmount + hrAmount);
  const total = round2(carAmount + lines.outstationAmount + lines.overnightAmount + lines.sundayAmount + lines.earlyAmount + lines.nightAmount + lines.driverDailyAmount + lines.parking + lines.toll + lines.others);
  const sales = num(i.salesValue);
  return { ...lines, extraHrHours: extraHr, carAmount, extrasAmount: round2(total - carAmount), total, salesValue: sales, purchaseValue: total, profit: round2(sales - total), billTypeForEdit: `${i.pattern}${i.category}` };
}

module.exports = { calculate, usageDays, usageHours, hoursAndMinutes };
