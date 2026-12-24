const Service = require("../services/dashboard.service");
const { ok } = require("../utils/response");

module.exports = { overview: async (req, res) => ok(res, await Service.overview(req)) };
