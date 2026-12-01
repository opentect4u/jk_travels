/** Applies db/migrations/*.sql in order, once each. Usage: npm run db:migrate (needs PG_* env vars). */
const fs = require("node:fs");
const path = require("node:path");
const { pool } = require("../config/db");

(async () => {
  await pool.query("CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const dir = path.join(__dirname, "..", "db", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await pool.query("SELECT name FROM public.schema_migrations");
  const done = new Set(rows.map((r) => r.name));
  for (const file of files) {
    if (done.has(file)) { console.log(`skip   ${file}`); continue; }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(fs.readFileSync(path.join(dir, file), "utf8"));
      await client.query("INSERT INTO public.schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`applied ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
  await pool.end();
})().catch((err) => { console.error("migration failed:", err.message); process.exit(1); });
