/**
 * The sales value of a closed duty: what the customer is billed for the trip as it really ran.
 * A port of the old app's "Get Price" panel (sales_duty_close_calculation_panel_details), written once and used by the price check and by the save.
 *
 * Billing pattern  1 = Pan India type, 2 = Kolkata type.      Duty category  1 = Local, 2 = Outstation.
 *   Pan India  local        extra km AND extra hours are billed
 *   Pan India  outstation   only extra km is billed (the minimum km grows with every day)
 *   Kolkata    local / outstation   only the larger of extra km and extra hours is billed (equal -> hours); an outstation trip is one package (1 day of basic rate)
 *
 * All inputs are plain numbers / "YYYY-MM-DD" / "HH:MM" strings; nothing here touches the database.
 */

const pad = (n) => String(n).padStart(2, "0");
const day = (s) => new Date(`${s}T00:00:00Z`);
const at = (date, time) => new Date(`${date}T${time.length === 5 ? `${time}:00` : time}Z`); // both parts local wall-clock: "Z" only keeps the arithmetic free of time zones
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (date, n) => iso(new Date(day(date).getTime() + n * 86_400_000));
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Calendar days of the trip, both ends counted (08-12 to 08-12 = 1). */
const usageDays = (start, end) => Math.round((day(end).getTime() - day(start).getTime()) / 86_400_000) + 1;
/** Hours from the start date + time to the end date + time (decimal). */
const usageHours = (startDate, startTime, endDate, endTime) => (at(endDate, endTime).getTime() - at(startDate, startTime).getTime()) / 3_600_000;
/** 8.5 -> { hr: 8, min: 30 } */
const hoursAndMinutes = (hours) => { const total = Math.round(Math.max(hours, 0) * 60); return { hr: Math.floor(total / 60), min: total % 60 }; };

/** Sundays from the first to the last day, both counted. */
const sundaysBetween = (start, end) => {
  let n = 0;
  for (let d = day(start); d <= day(end); d = new Date(d.getTime() + 86_400_000)) if (d.getUTCDay() === 0) n++;
  return n;
};

/**
 * `i` = { pattern, category, startDate, endDate, startTime, endTime, bookingEndDate, lastDayWave (0|1), usageDay, usageHours, usageKm,
 *         rates: { basicRate, minHr, minKm, extraHrRate, extraKmRate, outstationAllowance, outstationOvernightAllowance, sundayAllowance, earlyStartAllowance, earlyStartTime,
 *                  nightAllowance, nightAllowanceTime, driverDailyAllowance },
 *         parking, toll, others, purchaseValue }
 * Returns every line of the bill (count, rate, amount) and the totals.
 */
function calculate(i) {
  const r = i.rates;
  const lw = i.lastDayWave ? 1 : 0;
  const local = i.category === 1;
  const kolkata = i.pattern === 2;
  const days1 = i.usageDay; // calendar days of the trip

  // days billed at the basic rate, and the outstation allowance days
  let usageDay = 1, allowanceDays = 0, overnightDays = 0;
  const osAllowance = local ? 0 : num(r.outstationAllowance);
  const osOvernight = local ? 0 : num(r.outstationOvernightAllowance);
  if (!local) {
    allowanceDays = days1;
    overnightDays = days1 > 1 ? days1 - 1 - lw : 0;
    if (!kolkata) { usageDay = days1 - lw; allowanceDays = usageDay; overnightDays = usageDay - 1; } // Pan India outstation: every day is a billing day
    else allowanceDays = days1 - lw; // Kolkata outstation: one package, allowances still per day
  }
  usageDay = Math.max(usageDay, 0);
  overnightDays = Math.max(overnightDays, 0);
  allowanceDays = Math.max(allowanceDays, 0);

  // extra km / extra hours against the minimum of the billed days
  let extraKm = Math.max(0, num(i.usageKm) - num(r.minKm) * usageDay);
  let extraHr = Math.max(0, i.usageHours - num(r.minHr) * usageDay);
  let kmRate = num(r.extraKmRate), hrRate = num(r.extraHrRate);
  if (extraKm === 0) kmRate = 0;
  if (extraHr === 0) hrRate = 0;
  if (!local && !kolkata) { extraHr = 0; hrRate = 0; } // Pan India outstation: no extra hours

  let kmAmount = extraKm * kmRate, hrAmount = extraHr * hrRate;
  if (kolkata) { // only the larger one is billed; equal -> hours
    if (kmAmount > hrAmount) hrAmount = 0;
    else { kmAmount = 0; }
  }

  // night allowance: the trip ends after the night time
  let nightCount = 0;
  if (r.nightAllowanceTime && i.endTime) {
    const endAt = at(i.endDate, i.endTime);
    if (!local && lw === 1) {
      const nightAt = at(addDays(i.endDate, -1), r.nightAllowanceTime);
      const next6 = at(i.endDate, "06:00");
      if ((endAt > nightAt && endAt <= next6) || Math.abs(endAt.getTime() - nightAt.getTime()) / 86_400_000 >= 1) nightCount = 1;
    } else {
      const nightAt = at(local ? i.bookingEndDate : i.endDate, r.nightAllowanceTime);
      if (endAt > nightAt) nightCount = 1;
    }
  }

  // Sunday allowance: every Sunday of the trip (on a last-day-wave trip a final Sunday does not count)
  let sundays = sundaysBetween(i.startDate, i.endDate);
  if (sundays > 0 && lw === 1 && day(i.endDate).getUTCDay() === 0) sundays = 0;
  const sundayRate = sundays > 0 ? num(r.sundayAllowance) : 0;

  // early start: the trip starts before the early-start time
  const earlyCount = r.earlyStartTime && at(i.startDate, r.earlyStartTime) > at(i.startDate, i.startTime) ? 1 : 0;

  const basic = num(r.basicRate) * usageDay;
  const driverDaily = num(r.driverDailyAllowance) * usageDay;
  const lines = {
    usageDay, basicRate: num(r.basicRate), basic,
    extraKm, extraKmRate: kmRate, extraKmAmount: round2(kmAmount),
    extraHr: hoursAndMinutes(extraHr), extraHrRate: hrRate, extraHrAmount: round2(hrAmount),
    outstationDays: allowanceDays, outstationRate: osAllowance, outstationAmount: round2(osAllowance * allowanceDays),
    overnightDays, overnightRate: osOvernight, overnightAmount: round2(osOvernight * overnightDays),
    sundays, sundayRate, sundayAmount: round2(sundayRate * sundays),
    earlyCount, earlyRate: num(r.earlyStartAllowance), earlyAmount: round2(num(r.earlyStartAllowance) * earlyCount),
    nightCount, nightRate: num(r.nightAllowance), nightAmount: round2(num(r.nightAllowance) * nightCount),
    driverDailyDays: usageDay, driverDailyRate: num(r.driverDailyAllowance), driverDailyAmount: round2(driverDaily),
    parking: num(i.parking), toll: num(i.toll), others: num(i.others),
  };
  const carAmount = round2(basic + kmAmount + hrAmount);
  const total = round2(carAmount + lines.outstationAmount + lines.overnightAmount + lines.sundayAmount + lines.earlyAmount + lines.nightAmount + lines.driverDailyAmount + lines.parking + lines.toll + lines.others);
  const purchase = num(i.purchaseValue);
  return { ...lines, extraHrHours: extraHr, carAmount, extrasAmount: round2(total - carAmount), total, purchaseValue: purchase, profit: round2(total - purchase), billTypeForEdit: `${i.pattern}${i.category}` };
}

module.exports = { calculate, usageDays, usageHours, hoursAndMinutes, sundaysBetween };
