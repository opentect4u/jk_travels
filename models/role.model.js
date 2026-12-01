const { f_select } = require("./MasterModule");

/** All roles, most powerful first (for dropdowns and later role-based screens). */
const findAll = async () =>
  (await f_select("role_id AS \"roleId\", role_code AS \"code\", role_name AS \"name\", hierarchy_level AS \"level\"", "public.md_roles", "", "ORDER BY hierarchy_level")).rows;

module.exports = { findAll };
