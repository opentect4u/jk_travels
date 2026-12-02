/**
 * Reports what the signed-in user does in the browser (clicks, opened screens) to the audit trail.
 * Events are collected and sent in small batches (every couple of seconds, and when the tab is hidden). It never blocks the screen and never throws.
 * Only the label of what was clicked and the page path are sent: never typed text, form values or query strings.
 */
export interface ActivityEvent { type: "CLICK" | "VIEW" | "EDIT"; label: string; path: string; kind?: string }

const FLUSH_AFTER_MS = 2000;
const MAX_BATCH = 20; // the backend accepts at most 20 events per request
const DUPLICATE_WITHIN_MS = 500; // a double fire of the same click

let csrfToken: string | null = null;
let queue: ActivityEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let last = { key: "", at: 0 };

/** Set when the session is known (null = signed out: nothing is reported). */
export function setActivityCsrf(token: string | null) {
  csrfToken = token;
  if (!token) queue = [];
}

export function flushActivity() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!csrfToken || queue.length === 0) return;
  const batch = queue.slice(0, MAX_BATCH);
  queue = queue.slice(MAX_BATCH);
  // keepalive lets the request finish even while the page is closing; a failure is ignored (the trail must never get in the user's way)
  fetch("/api/audit/events", { method: "POST", headers: { "content-type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify({ events: batch }), keepalive: true }).catch(() => {});
  if (queue.length) timer = setTimeout(flushActivity, FLUSH_AFTER_MS);
}

export function trackActivity(event: ActivityEvent) {
  if (!csrfToken || !event.label.trim()) return;
  const key = `${event.type}|${event.label}|${event.path}`;
  const now = Date.now();
  if (key === last.key && now - last.at < DUPLICATE_WITHIN_MS) return;
  last = { key, at: now };
  queue.push({ ...event, label: event.label.replace(/\s+/g, " ").trim().slice(0, 120) });
  if (queue.length >= MAX_BATCH) return flushActivity();
  if (!timer) timer = setTimeout(flushActivity, FLUSH_AFTER_MS);
}

const CLICKABLE = 'a, button, [role="menuitem"], [role="tab"], [role="option"], summary, [data-audit]';

/** What the user clicked on, as a short name ("Add supplier") and a kind ("button"); null for clicks that mean nothing (plain text, blanks). */
export function describeClick(target: EventTarget | null): { label: string; kind: string } | null {
  const el = target instanceof Element ? target.closest(CLICKABLE) : null;
  if (!el || el.getAttribute("data-audit") === "off") return null;
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const label = el.getAttribute("data-audit") || el.getAttribute("aria-label") || text || el.getAttribute("title") || "";
  if (!label) return null;
  const role = el.getAttribute("role");
  const kind = role === "menuitem" ? "menu item" : role === "tab" ? "tab" : role === "option" ? "option" : el.tagName === "A" ? "link" : "button";
  return { label, kind };
}
