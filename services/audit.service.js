/**
 * Audit trail + system log writer. Anything that happens in the app ends up here: the sign-in code, the generic request logger (saves, deletes,
 * errors) and the browser (clicks, opened screens). Writing NEVER breaks the request it describes: a failure is only logged to the console.
 * Nothing sensitive is stored: no passwords, tokens, request bodies or query strings.
 */
const config = require("../config");
const Audit = require("../models/audit.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");

const A = config.audit;
const cut = (v, n) => (v === undefined || v === null || v === "" ? null : String(v).slice(0, n));
const pathOnly = (url) => String(url || "").split("?")[0].split("#")[0];

/** Who is behind a request: from the verified session (null fields when nobody is signed in). */
function actorOf(req) {
  const u = req?.auth?.user;
  return {
    userId: u?.id ?? null, employeeId: u?.employeeId ?? null, userName: cut(u?.name, 150), roleName: cut(u?.roleName, 60),
    scopeBranchId: req?.auth?.scope?.mode === config.scope.BRANCH ? req.auth.scope.branchId : null,
  };
}
const ipOf = (req) => cut(req?.ip, 64);
const agentOf = (req) => cut(req?.get?.("user-agent"), 400);

/** Fire and forget. Returns the promise only so tests can await it. */
async function write(row) {
  if (!A.enabled) return;
  try {
    await Audit.insert({
      level: A.levels.INFO, userId: null, employeeId: null, userName: null, roleName: null, scopeBranchId: null, module: null, pagePath: null, httpMethod: null, apiPath: null,
      statusCode: null, errorCode: null, errorDetail: null, ip: null, userAgent: null, createdBy: row.userName || "system", ...row,
      narration: String(row.narration).slice(0, 2000),
    });
  } catch (err) {
    console.error("[audit] could not write the audit record:", err.message);
  }
}

// ---- 1. the browser: clicks and opened screens ------------------------------------------------------------------------------------
/** `events` = [{ type: CLICK|VIEW|EDIT, label, path, kind }] reported by the signed-in user's browser. Validated and trimmed here. */
async function recordClientEvents(req, events) {
  if (!Array.isArray(events) || events.length === 0) throw badRequest("VALIDATION_ERROR", "No events were sent.");
  if (events.length > A.maxEventsPerRequest) throw badRequest("VALIDATION_ERROR", `At most ${A.maxEventsPerRequest} events at a time.`);
  const actor = actorOf(req);
  const who = actor.userName || "A user";
  const rows = [];
  for (const e of events) {
    const type = String(e?.type ?? "").toUpperCase();
    const label = cut(String(e?.label ?? "").replace(/\s+/g, " ").trim(), A.maxLabelLength);
    const path = cut(pathOnly(e?.path), A.maxPathLength);
    if (!A.clientActions.includes(type) || !label || !path || !path.startsWith("/")) continue; // silently drop anything malformed
    const kind = cut(e?.kind, 20);
    const narration = type === "CLICK" ? `${who} clicked on '${label}'${kind ? ` ${kind}` : ""}` : type === "EDIT" ? `${who} opened the edit screen: ${label}` : `${who} opened ${label}`;
    rows.push({ ...actor, actionType: type, narration: `${narration} (${path})`, pagePath: path, ip: ipOf(req), userAgent: agentOf(req), createdBy: actor.userName || "system" });
  }
  await Promise.all(rows.map(write));
  return { saved: rows.length };
}

// ---- 2. the server: saves, deletes and errors -------------------------------------------------------------------------------------
const VERBS = { POST: ["CREATE", "added"], PUT: ["UPDATE", "updated"], PATCH: ["UPDATE", "updated"], DELETE: ["DELETE", "deleted"] };
const humanize = (s) => s.replace(/[-_]+/g, " ");

/** "/api/suppliers/12/vehicles" -> { module: "suppliers", what: "supplier vehicles", id: "12" } */
function describePath(apiPath) {
  const parts = apiPath.replace(/^\/api\//, "").split("/").filter(Boolean);
  const module = parts[0] ?? "";
  const idPart = parts.slice(1).find((p) => /^\d+$/.test(p));
  const names = parts.slice(1).filter((p) => !/^\d+$/.test(p));
  const base = A.moduleLabels[module] ?? humanize(module);
  const what = names.length ? `${base} ${names.map(humanize).join(" ")}` : base;
  return { module, what, id: idPart ?? null };
}

/** Called once the response of an /api request has been sent. Logs saves, deletes, opened files and every error response. */
function recordHttp(req, res) {
  if (!A.enabled) return;
  const apiPath = pathOnly(req.originalUrl);
  if (A.skipPaths.includes(apiPath)) return;
  const status = res.statusCode;
  const isError = status >= 400;
  const mutating = Boolean(VERBS[req.method]);
  const opensFile = req.method === "GET" && !isError && A.viewPathSuffixes.some((s) => apiPath.endsWith(s));
  if (!isError && !(mutating && !A.authPaths.some((p) => apiPath === p || apiPath.startsWith(`${p}/`))) && !opensFile) return;
  if (status === 401 && apiPath.startsWith("/api/auth/")) return; // expected: the sign-in screen / expired session

  const actor = actorOf(req);
  const who = actor.userName || "Someone who is not signed in";
  const { module, what, id } = describePath(apiPath);
  const target = `${what}${id ? ` (id ${id})` : ""}`;
  const failure = res.locals?.auditError ?? {};
  const base = { ...actor, module: cut(module, 60), httpMethod: req.method, apiPath: cut(apiPath, 300), statusCode: status, ip: ipOf(req), userAgent: agentOf(req), createdBy: actor.userName || "system" };

  if (isError) {
    const verb = mutating ? `${VERBS[req.method][1]}` : "opened";
    return write({
      ...base, actionType: A.actions.ERROR, level: status >= 500 ? A.levels.ERROR : A.levels.WARN, errorCode: cut(failure.code, 60), errorDetail: cut(failure.detail, A.maxErrorDetailLength),
      narration: `${who} got an error (${status}${failure.code ? ` ${failure.code}` : ""}) while trying to ${req.method === "GET" ? "open" : verb === "added" ? "add" : verb.replace(/d$/, "")} ${target}${failure.message ? `: ${failure.message}` : ""}`,
    });
  }
  if (opensFile) return write({ ...base, actionType: A.actions.VIEW, narration: `${who} opened a file of ${target}` });
  const [actionType, verb] = VERBS[req.method];
  return write({ ...base, actionType: A.actions[actionType], narration: `${who} ${verb} ${target}` });
}

// ---- 3. sign-in events (written next to auth.login_history) ----------------------------------------------------------------------
const AUTH_EVENTS = {
  [config.events.LOGIN_SUCCESS]: { type: "LOGIN", level: "INFO", text: (n) => `${n} signed in` },
  [config.events.LOGIN_FAILED]: { type: "LOGIN_FAILED", level: "WARN", text: (n, r) => `Failed sign-in attempt for '${n}'${r ? ` (${r})` : ""}` },
  [config.events.LOGIN_BLOCKED]: { type: "LOGIN_FAILED", level: "WARN", text: (n, r) => `Sign-in blocked for '${n}'${r ? ` (${r})` : ""}` },
  [config.events.CAPTCHA_FAILED]: { type: "LOGIN_FAILED", level: "WARN", text: (n) => `Wrong captcha on the sign-in of '${n}'` },
  [config.events.ACCOUNT_LOCKED]: { type: "SYSTEM", level: "WARN", text: (n, r) => `The account of '${n}' was locked${r ? ` (${r})` : ""}` },
  [config.events.ACCOUNT_UNLOCKED]: { type: "UPDATE", level: "INFO", text: (n, r) => `The account of '${n}' was unlocked${r ? ` (${r})` : ""}` },
  [config.events.LOGOUT]: { type: "LOGOUT", level: "INFO", text: (n) => `${n} signed out` },
  [config.events.PASSWORD_CHANGED]: { type: "UPDATE", level: "INFO", text: (n, r) => `${n} had the password changed${r ? ` (${r})` : ""}` },
  [config.events.SCOPE_SELECTED]: { type: "UPDATE", level: "INFO", text: (n) => `${n} chose the working mode (Global / branch)` },
};

/** Mirror of an auth.login_history row (same fields), so the sign-in events show up in the one trail. */
async function recordAuth({ userId = null, username = null, event, reason = null, ip = null, userAgent = null }) {
  const def = AUTH_EVENTS[event];
  if (!def || !A.enabled) return;
  let name = username;
  if (userId) { try { name = (await Audit.userName(userId)) ?? username; } catch { /* the login name is enough */ } }
  const shown = name || "Unknown user";
  await write({
    actionType: def.type, level: def.level, userId, userName: cut(shown, 150), narration: def.text(shown, reason), module: "auth", ip: cut(ip, 64), userAgent: cut(userAgent, 400), createdBy: cut(shown, 150),
    ...(def.level === "WARN" ? { errorCode: cut(event, 60) } : {}),
  });
}

// ---- 4. looking at the trail and soft deleting ------------------------------------------------------------------------------------
/** Soft delete a record: stays in the table, flagged deleted with who / when / why (also appended to its narration). */
async function softDelete(req, id, reasonRaw) {
  const reason = String(reasonRaw ?? "").replace(/\s+/g, " ").trim();
  if (reason.length < A.deleteReasonMinLength) throw badRequest("VALIDATION_ERROR", `Give the reason for deleting this record (at least ${A.deleteReasonMinLength} characters).`, { fields: { reason: `Give the reason (at least ${A.deleteReasonMinLength} characters).` } });
  if (reason.length > A.deleteReasonMaxLength) throw badRequest("VALIDATION_ERROR", `The reason must be at most ${A.deleteReasonMaxLength} characters.`, { fields: { reason: `At most ${A.deleteReasonMaxLength} characters.` } });
  const existing = await Audit.findById(id);
  if (!existing) throw new AppError(404, "NOT_FOUND", "Audit record not found.");
  if (existing.deleted) throw badRequest("ALREADY_DELETED", "This record is already deleted.");
  const done = await withTransaction((tx) => Audit.softDelete(id, { userId: req.auth.user.id, userName: req.auth.user.name, reason }, tx));
  if (!done) throw new AppError(404, "NOT_FOUND", "Audit record not found.");
}

module.exports = { write, recordClientEvents, recordHttp, recordAuth, softDelete };
