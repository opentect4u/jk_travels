const Service = require("../services/report.service");
const { ok } = require("../utils/response");

const keyOf = (req) => String(req.params.key ?? "").slice(0, 60);

async function exportReport(req, res) {
  const { buffer, filename, contentType } = await Service.exportReport(req, keyOf(req));
  res.set({ "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.send(buffer);
}

module.exports = {
  catalog: async (req, res) => ok(res, Service.catalog(req)),
  meta: async (req, res) => ok(res, await Service.meta(req, keyOf(req))),
  page: async (req, res) => ok(res, await Service.page(req, keyOf(req))),
  exportReport,
};
