/**
 * The rates a duty slip is priced with (sales and purchase). Two are fixed (minimum hours, minimum km); the rest, the basic rate included, the user may change
 * on the close / edit duty screen before the bill is worked out. Nothing here touches the database.
 */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const hhmm = (t) => String(t ?? "").slice(0, 5);

/** key -> kind. "whole": whole number (the saved columns hold whole numbers), "decimal": 2 decimals (extra km rate), "time": HH:MM. */
const EDITABLE = {
  basicRate: "whole", extraHrRate: "whole", extraKmRate: "decimal", outstationAllowance: "whole", outstationOvernightAllowance: "whole", sundayAllowance: "whole",
  earlyStartAllowance: "whole", earlyStartTime: "time", nightAllowance: "whole", nightAllowanceTime: "time", driverDailyAllowance: "whole",
};

/** No agreement rate (or one without minimums): the minimum hours / km of the duty type master (`duty` = { minHr, minKm }) stand in. Rates already holding a minimum are kept. */
const fillMinimums = (rates, duty) => ({ ...rates, minHr: num(rates?.minHr) || num(duty?.minHr), minKm: num(rates?.minKm) || num(duty?.minKm) });

/** What the screen shows: every rate as a plain number / "HH:MM" (the fixed ones first). */
const shape = (r) => ({
  minHr: num(r.minHr), minKm: num(r.minKm), basicRate: num(r.basicRate),
  extraHrRate: num(r.extraHrRate), extraKmRate: num(r.extraKmRate), outstationAllowance: num(r.outstationAllowance), outstationOvernightAllowance: num(r.outstationOvernightAllowance),
  sundayAllowance: num(r.sundayAllowance), earlyStartAllowance: num(r.earlyStartAllowance), earlyStartTime: hhmm(r.earlyStartTime) || "00:00",
  nightAllowance: num(r.nightAllowance), nightAllowanceTime: hhmm(r.nightAllowanceTime) || "00:00", driverDailyAllowance: num(r.driverDailyAllowance),
});

/**
 * `rates` = the rates of the chosen source (booking / agreement / saved slip); `raw` = what the user typed (JSON text or object, only the editable keys count).
 * Returns { rates, errors }: errors are keyed "rates.<key>". The fixed rates are never taken from `raw`.
 */
function applyOverrides(rates, raw, max) {
  let body = raw;
  if (typeof raw === "string" && raw.trim() !== "") { try { body = JSON.parse(raw); } catch { return { rates, errors: { rates: "The rates could not be read." } }; } }
  if (!body || typeof body !== "object") return { rates, errors: {} };
  const out = { ...rates };
  const errors = {};
  for (const [key, kind] of Object.entries(EDITABLE)) {
    if (!(key in body)) continue;
    const text = String(body[key] ?? "").trim();
    if (kind === "time") {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text.slice(0, 5)) || (text.length > 5 && !/^:[0-5]\d$/.test(text.slice(5)))) errors[`rates.${key}`] = "Enter a time as HH:MM.";
      else out[key] = `${text.slice(0, 5)}:00`;
      continue;
    }
    const n = Number(text);
    if (text === "" || !Number.isFinite(n) || n < 0 || n > max || (kind === "whole" ? !Number.isInteger(n) : Math.round(n * 100) / 100 !== n)) {
      errors[`rates.${key}`] = kind === "whole" ? `Enter a whole number from 0 to ${max}.` : `Enter a number from 0 to ${max} (at most 2 decimals).`;
    } else out[key] = n;
  }
  return { rates: out, errors };
}

module.exports = { EDITABLE, shape, applyOverrides, fillMinimums };
