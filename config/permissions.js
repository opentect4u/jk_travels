/**
 * PERMISSION CATALOG - the screens that exist today and what can be done on each. It drives:
 *   - the checks on every API route (middleware/requirePermission.js: key = "<page>.<operation>"),
 *   - the permission editor of the Superadmin (Menu > Submenu > Page > Operations),
 *   - the default permissions of a role (md_role_permission, copied to a user when they first get that role).
 * Only screens that are BUILT are listed. When a new screen is finished, add it here (and `perm` on its menu link in the frontend's config/admin-menu.ts).
 * The Superadmin always has everything and is never listed. The frontend maps its pages to these same keys (config/admin-menu.ts, PAGE_PERMISSIONS).
 */
const OPERATIONS = {
  view: "View",
  add: "Add",
  edit: "Edit",
  delete: "Delete",
  lock: "Lock / unlock",
  reset: "Reset password",
  labels: "Add / remove labels",
  remarks: "Edit remarks",
  dutyslip: "Print duty slip",
  placard: "Create placard",
  notify: "Send booking confirmation",
  export: "Download the list as Excel or PDF",
  clone: "Clone duty details",
  details: "Add / remove guest details",
  cancel: "Cancel booking",
  confirm: "Confirm / unconfirm booking",
  allot: "Allot booking (own vehicle or supplier)",
  dispatch: "Dispatch booking",
  email: "Email an invoice",
  attach: "Add / remove attachments",
};

const VAE = ["view", "add", "edit"];
const page = (key, label, ops = VAE) => ({ key, label, ops });

/** Menu (group) > Submenu (section) > Page. Labels are what the editor shows. */
const CATALOG = [
  {
    group: "Master",
    sections: [
      { section: "Customer", pages: [page("customers", "Customer Details"), page("divisions", "Divisions (addresses, guests, billing guests)"), page("division-rates", "Division rates"), page("booking-persons", "Booking persons")] },
      { section: "Location", pages: [page("states", "State Details"), page("cities", "City Details")] },
      { section: "Vehicle", pages: [page("vehicle-types", "Vehicle Type Details"), page("vehicles", "Vehicle Details")] },
      { section: "Accounts", pages: [page("banks", "Bank Account Details"), page("billing-items", "Billing Items"), page("expense-heads", "Expense Heads")] },
      { section: "Suppliers", pages: [page("suppliers", "Suppliers Details"), page("supplier-vehicles", "Supplier vehicles"), page("supplier-drivers", "Supplier drivers"), page("supplier-rates", "Supplier rates (contract dates and rate card)")] },
      { section: "My Company", pages: [page("companies", "Branch Master"), page("employees", "Employee Details"), page("drivers", "Driver Details")] },
      { section: "Others", pages: [page("labels", "Labels"), page("duty-types", "Duty Types"), page("service-types", "Service Types")] },
    ],
  },
  { group: "Booking", sections: [{ section: "Bookings", pages: [
    page("bookings", "Bookings (new booking)", ["view", "add"]),
    page("sales-duty-slips", "Sales - Duties (duty slip received list, close duty)", ["view", "edit", "cancel"]),
    page("purchase-duty-slips", "Purchase - Duties (duty slip received list, close duty, edit duty slip)", ["view", "edit"]),
    page("sales-invoices", "Sales - Invoice (add a sales invoice from unbilled duties; view activity, print, download, email, edit, cancel, attachments, dispatch and track)", ["view", "add", "cancel", "edit", "email", "attach", "dispatch"]),
    page("sales-receipts", "Sales - Receipts (money received from customers: add, edit, cancel, email)", ["view", "add", "edit", "cancel", "email"]),
    page("sales-settlements", "Sales - Settlement (match receipts with invoices: create, cancel, email)", ["view", "add", "cancel", "email"]),
    page("purchase-payments", "Purchase - Payment (money paid to suppliers: add, edit, cancel, email)", ["view", "add", "edit", "cancel", "email"]),
    page("purchase-settlements", "Purchase - Settlement (match payments with purchase invoices: create, cancel, email)", ["view", "add", "cancel", "email"]),
    page("purchase-invoices", "Purchase - Invoice (add a purchase invoice from unbilled purchase duties; lists, view & print, activity, download, email, cancel)", ["view", "add", "cancel", "email"]),
    page("group-bookings", "Group booking (create a group, upload its bookings from Excel, edit it, cancel or add / remove its bookings)", ["view", "add", "edit", "cancel"]),
    page("upcoming-bookings", "Upcoming bookings (list, view booking and row actions)", ["view", "labels", "remarks", "dutyslip", "placard", "clone", "details", "cancel", "confirm", "allot", "dispatch", "notify", "edit", "export"]),
  ] }] },
  { group: "Report", sections: [{ section: "Reports", pages: [
    page("reports-sales", "Sales & receivables reports (sales register, customer outstanding, receipts register)", ["view", "export"]),
    page("reports-purchase", "Purchase & payables reports (purchase register, supplier outstanding, payments register, TDS, GST summary)", ["view", "export"]),
    page("reports-operations", "Operations reports (booking register, customer / supplier business, vehicle / driver duties, cancelled bookings, document expiry)", ["view", "export"]),
  ] }, { section: "Supplier rates", pages: [page("supplier-rate-view", "Suppliers / Vendor Rate Details (report and rate list)", ["view"])] }] },
  { group: "User Management", sections: [{ section: "Users and system", pages: [page("users", "User Management", ["view", "lock", "reset"]), page("audit", "Audit Trail", ["view", "delete"])] }] },
];

/** Every page of the catalog, flat. */
const PAGES = CATALOG.flatMap((g) => g.sections.flatMap((s) => s.pages.map((p) => ({ ...p, group: g.group, section: s.section }))));
/** Every valid permission key, e.g. "suppliers.edit". */
const KEYS = new Set(PAGES.flatMap((p) => p.ops.map((op) => `${p.key}.${op}`)));

/** What an Admin may do straight away (what the old role check allowed): the permission keys copied to a user who first gets the role (md_role_permission). */
const ADMIN_PAGES = ["customers", "divisions", "division-rates", "booking-persons", "vehicle-types", "vehicles", "banks", "suppliers", "supplier-vehicles", "supplier-drivers", "supplier-rates", "employees", "drivers", "duty-types"];
const ROLE_DEFAULTS = {
  ADMIN: [...ADMIN_PAGES.flatMap((k) => VAE.map((op) => `${k}.${op}`)), "supplier-rate-view.view"],
};

module.exports = { OPERATIONS, CATALOG, PAGES, KEYS, ROLE_DEFAULTS };
