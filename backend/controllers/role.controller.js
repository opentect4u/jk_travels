const RoleModel = require("../models/role.model");
const { ok } = require("../utils/response");

/** GET /roles */
async function list(req, res) {
  ok(res, { roles: await RoleModel.findAll() });
}

module.exports = { list };
