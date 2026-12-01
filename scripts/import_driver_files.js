/**
 * One-time (safe to re-run): copies the files that existing drivers already have in the legacy app
 * (booking/assets/driver_details/<folder>/<name>) into this backend's uploads/drivers/<folder>/ so they preview in the new screens.
 * Only files that an driver row actually points to are copied; nothing is overwritten or deleted.
 *
 *   npm run import:driver-files                       (legacy folder is found next to this project)
 *   npm run import:driver-files -- /path/to/driver_details
 */
const fs = require("node:fs");
const path = require("node:path");
const config = require("../config");
const { pool } = require("../config/db");

const source = path.resolve(process.argv[2] || path.join(__dirname, "../../../assets/booking/assets/driver_details"));
const kinds = Object.values(config.driver.upload.kinds);

(async () => {
  if (!fs.existsSync(source)) throw new Error(`Legacy folder not found: ${source}\nPass it as the first argument.`);
  let copied = 0, existing = 0; const missing = [];
  for (const k of kinds) {
    const target = path.resolve(__dirname, "..", config.driver.upload.dir, k.folder);
    fs.mkdirSync(target, { recursive: true });
    const { rows } = await pool.query(`SELECT driver_details_id AS id, ${k.column} AS name FROM public.md_driver_details WHERE COALESCE(${k.column}, '') <> ''`);
    for (const { id, name } of rows) {
      const base = path.basename(name);
      const from = path.join(source, k.folder, base);
      const to = path.join(target, base);
      if (fs.existsSync(to)) existing++;
      else if (fs.existsSync(from)) { fs.copyFileSync(from, to); copied++; }
      else missing.push(`driver ${id}: ${k.folder}/${base}`);
    }
  }
  console.log(`copied ${copied}, already there ${existing}, not found in the legacy folder ${missing.length}`);
  missing.forEach((m) => console.log("  missing:", m));
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
