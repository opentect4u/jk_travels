// Single entry point for cPanel (Setup Node.js App -> Application startup file = server.js)
//   /api/*  -> Express backend (./backend/app.js)
//   others  -> Next.js production build (./frontend/.next)
const http = require("http");
const fs = require("fs");
const path = require("path");

process.env.NODE_ENV = process.env.NODE_ENV || "production";

const FRONTEND_DIR = path.join(__dirname, "frontend");

// Reuse the config baked in at build time, so next.config.ts (and typescript) are not needed on the server.
try {
  const required = JSON.parse(fs.readFileSync(path.join(FRONTEND_DIR, ".next", "required-server-files.json"), "utf8"));
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(required.config);
} catch (err) {
  console.error("Could not read frontend/.next/required-server-files.json:", err.message);
  process.exit(1);
}

const next = require("next");
const backend = require("./backend/app"); // Express app: mounts /api, 404 + error handlers
const { pool } = require("./backend/config/db");
const { startSessionCleanup } = require("./backend/jobs/sessionCleanup");

const web = next({ dev: false, dir: FRONTEND_DIR });
const handleWeb = web.getRequestHandler();

web
  .prepare()
  .then(() => {
    const server = http.createServer((req, res) => {
      if (req.url === "/api" || req.url.startsWith("/api/") || req.url.startsWith("/api?")) return backend(req, res);
      return handleWeb(req, res);
    });
    server.keepAliveTimeout = 65 * 1000;
    server.headersTimeout = 70 * 1000;

    server.listen(process.env.PORT || 3000, () => {
      console.log(`JK Travels listening (${process.env.NODE_ENV})`);
      startSessionCleanup();
    });

    const shutdown = () => server.close(() => pool.end().finally(() => process.exit(0)));
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  })
  .catch((err) => {
    console.error("Startup failed:", err);
    process.exit(1);
  });