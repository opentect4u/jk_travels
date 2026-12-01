/**
 * One-time (safe to re-run): copies the GST certificates that division addresses already have in the legacy app
 * (booking/assets/customer_details/gst/<name>) into this backend's uploads/division-addresses/gst/ so they open in the new screens.
 * Only files that an address row actually points to are copied; nothing is overwritten or deleted.
 *
 *   npm run import:division-address-files
 *   npm run import:division-address-files -- /path/to/customer_details
 */
const fs = require("node:fs");
const path = require("node:path");
const config = require("../config");
const { pool } = require("../config/db");

const source = path.resolve(process.argv[2] || path.join(__dirname, "../../../assets/booking/assets/customer_details"));
const k = config.divisionAddress.upload.kinds.gstAttach;

(async () => {
  if (!fs.existsSync(source)) throw new Error(`Legacy folder not found: ${source}\nPass it as the first argument.`);
  const target = path.resolve(__dirname, "..", config.divisionAddress.upload.dir, k.folder);
  fs.mkdirSync(target, { recursive: true });
  let copied = 0, existing = 0; const missing = [];
  const { rows } = await pool.query(`SELECT company_customer_division_address_details_id AS id, ${k.column} AS name FROM public.md_company_customer_division_address_details WHERE COALESCE(${k.column}, '') <> ''`);
  for (const { id, name } of rows) {
    const base = path.basename(name);
    const from = path.join(source, k.folder, base), to = path.join(target, base);
    if (fs.existsSync(to)) existing++;
    else if (fs.existsSync(from)) { fs.copyFileSync(from, to); copied++; }
    else missing.push(`address ${id}: ${k.folder}/${base}`);
  }
  console.log(`copied ${copied}, already there ${existing}, not found in the legacy folder ${missing.length}`);
  missing.forEach((m) => console.log("  missing:", m));
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
