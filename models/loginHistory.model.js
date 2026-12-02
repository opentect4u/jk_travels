const { f_insert } = require("./MasterModule");
const Audit = require("../services/audit.service");

/** Append-only audit record. Pass `tx` to make it part of the surrounding transaction (it commits or rolls back with it). */
const record = async ({ userId = null, username = null, event, reason = null, ip = null, userAgent = null }, tx) => {
  const done = await f_insert("auth.login_history", "(user_id, username, event, reason, ip, user_agent)", "($1,$2,$3,$4,$5,$6)", "", 0,
    [userId, username ? String(username).slice(0, 100) : null, event, reason, ip, userAgent], tx);
  Audit.recordAuth({ userId, username, event, reason, ip, userAgent }); // the same event in the audit trail (fire and forget)
  return done;
};

module.exports = { record };
