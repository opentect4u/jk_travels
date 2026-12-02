const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const config = require("./config");
const routes = require("./routes");
const { notFound, errorHandler } = require("./middleware/errorHandler");
const Audit = require("./services/audit.service");

const app = express();
app.set("trust proxy", config.server.trustProxy);
app.disable("x-powered-by");

app.use(helmet());
app.use(express.json({ limit: config.server.jsonBodyLimit }));
app.use(cookieParser());
app.use("/api", (req, res, next) => { res.set("Cache-Control", "no-store"); next(); }); // never cache API/auth responses
// Audit trail: once a response has been sent, the saves, deletes and errors of the request are written to td_audit_trail (never delays or breaks the request).
app.use("/api", (req, res, next) => { res.on("finish", () => { Audit.recordHttp(req, res); }); next(); });
app.use("/api", routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
