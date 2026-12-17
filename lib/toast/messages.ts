/**
 * What the toast says for a call made through apiRequest, worked out from the HTTP method and the path (ids are ignored).
 * Add a line here to give an action its own wording; the first matching rule wins. A page can still override a single call:
 * apiRequest(path, init, { toast: "Custom message" }) or { toast: false } for none.
 */
interface Rule { method?: string; path: RegExp; success?: string | false; /** false = errors of this call raise no toast either */ errors?: boolean }

const RULES: Rule[] = [
  // calls that only work something out or record a view: no toast at all (errors show where the user is typing)
  { path: /\/(price|duplicate-check|events)$/, success: false, errors: false },
  { path: /\/auth\/(login|logout|scope)$|^\/(login|logout|scope)$/, success: false, errors: false },
  // checks before a save: only a failure is worth a toast
  { path: /\/(preview|edit-preview)$/, success: false },
  { path: /\/(duty-slip|placard)$/, success: false },

  // booking lifecycle
  { path: /\/allot\/own$/, success: "Booking allotted to your own vehicle." },
  { path: /\/allot\/supplier$/, success: "Booking allotted to the supplier." },
  { path: /\/allot\/parts$/, success: "Vehicle and driver saved." },
  { path: /\/allot\/clear$/, success: "Allotment cleared." },
  { path: /\/allot-supplier$/, success: "Bookings allotted to the supplier." },
  { path: /\/undispatch$/, success: "Dispatch cancelled." },
  { path: /\/dispatch$/, success: "Booking dispatched." },
  { path: /\/cancel-received$/, success: "Duty slip received cancelled." },
  { path: /\/slip-received$/, success: "Duty slip marked as received." },
  { path: /\/unconfirm$/, success: "Booking unconfirmed." },
  { path: /\/confirm$/, success: "Booking confirmed." },
  { path: /\/clone$/, success: "Booking copied." },
  { path: /\/cancel$/, success: "Cancelled successfully." },
  { path: /\/(confirmation|guest-details|vehicle-details|email)$/, success: "Details sent." },
  { method: "POST", path: /\/guests$/, success: "Guest added." },
  { method: "DELETE", path: /\/guests\/:id$/, success: "Guest removed." },
  { method: "PUT", path: /\/labels$/, success: "Labels saved." },
  { method: "PUT", path: /\/remarks$/, success: "Remarks saved." },
  { path: /^\/bookings$/, method: "POST", success: "Booking created." },
  { method: "PUT", path: /^\/bookings\/:id\/edit$|\/booking-edit\/:id$/, success: "Booking updated." },

  // groups
  { path: /\/add-bookings$/, success: "Bookings added to the group." },
  { path: /\/remove-bookings$/, success: "Bookings removed from the group." },
  { path: /\/upload$/, success: "Bookings uploaded." },

  // duties, invoices
  { method: "POST", path: /\/close$/, success: "Duty slip saved." },
  { method: "POST", path: /\/edit$/, success: "Duty slip updated." },
  { path: /\/remove-unbilled$/, success: "Removed from unbilled." },
  { method: "POST", path: /\/update$/, success: "Updated successfully." },

  // files
  { method: "POST", path: /\/attachments$/, success: "Attachment added." },
  { path: /\/attachments\/:id\/remove$/, success: "Attachment removed." },
  { method: "POST", path: /\/documents$/, success: "Document uploaded." },
  { method: "DELETE", path: /\/documents\/:id$/, success: "Document deleted." },
  { method: "PUT", path: /\/documents\/:id\/remove$/, success: "Document removed." },

  // users and permissions
  { path: /\/unlock$/, success: "User unlocked." },
  { path: /\/lock$/, success: "User locked." },
  { path: /\/reset-password$/, success: "Password reset." },
  { path: /\/change-password$/, success: "Password changed." },
  { method: "PUT", path: /\/permissions$/, success: "Permissions saved." },
  { method: "PUT", path: /\/card$/, success: "Rates saved." },
  { method: "PUT", path: /\/copy$/, success: "Rates copied." },
  { method: "DELETE", path: /^\/audit\/:id$/, success: "Record deleted." },
];

const normalise = (path: string) => path.split("?")[0].replace(/\/\d+(?=\/|$)/g, "/:id");

export interface Wording { success: string | false; errors: boolean }
/** The wording for a call: `success` false = no success toast, `errors` false = no error toast either. */
export function wordingFor(method: string, rawPath: string): Wording {
  const path = normalise(rawPath);
  const hit = RULES.find((r) => (!r.method || r.method === method) && r.path.test(path));
  if (hit) return { success: hit.success ?? "Saved successfully.", errors: hit.errors !== false };
  if (method === "DELETE") return { success: "Deleted successfully.", errors: true };
  if (method === "PUT" || method === "PATCH") return { success: "Updated successfully.", errors: true };
  // a POST to a collection (/branches, /vehicles ...) adds a record; any other POST is an action
  return { success: /^\/[^/]+$/.test(path) ? "Added successfully." : "Saved successfully.", errors: true };
}
