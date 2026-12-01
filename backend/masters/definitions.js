/**
 * ONE definition per simple master. The generic model / service / controller / router (models/master.model.js, services/master.service.js,
 * controllers/master.controller.js, routes/master.routes.js) do everything else: list (server-side paging / sort / search), detail,
 * create, update, validation, uniqueness, branch scope, form dropdown data.
 *
 * def fields
 *   slug, label        URL part (/api/masters/<slug>) and the singular name used in messages
 *   table, idColumn    the legacy table and its primary key (legacy names are kept as they are)
 *   statusColumn       '1' / '0' column behind the Active switch (null = the table has none)
 *   branchColumn       column holding the branch (company_details_id; 0 = global); null = shared data with no branch
 *   roles              who may open / change it
 *   fields[]           { key, column, type, label, required, max, ... }   type: text | digits | percent | select
 *       text    max, upper (store upper-case), pattern + patternMessage
 *       digits  length (exactly N digits) or min + max (a range)
 *       percent a number 0-100 with up to 2 decimals
 *       select  lookup { table, id, label, order, extra? }  (a value that must exist in the lookup table)
 *   unique[]           { fields: [keys], message }   case-insensitive, within the same branch when the table has one
 *   list               { joins, select, sortable, searchable, defaultSort }  (main table alias is `t`; the branch is `cb`; select / sortable may be
 *                      functions of the request when a value depends on the user's branch scope)
 */
const config = require("../config");

const { sharedRoles, branchRoles, nameMaxLength } = config.masters;

const states = {
  slug: "states", label: "State",
  table: "public.md_state", idColumn: "state_id", statusColumn: "status", branchColumn: null, roles: sharedRoles,
  fields: [
    { key: "name", column: "state_name", type: "text", label: "State name", required: true, max: nameMaxLength },
    { key: "code", column: "state_code", type: "digits", length: 2, label: "State code" },
  ],
  unique: [
    { fields: ["name"], message: "A state with this name already exists." },
    { fields: ["code"], message: "This state code is already used by another state." },
  ],
  list: { sortable: { name: "lower(t.state_name)", code: "t.state_code" }, searchable: ["t.state_name", "t.state_code"], defaultSort: "name" },
};

const cities = {
  slug: "cities", label: "City",
  table: "public.md_city", idColumn: "city_id", statusColumn: "status", branchColumn: null, roles: sharedRoles,
  fields: [
    { key: "stateId", column: "state_id", type: "select", label: "State", required: true, lookup: { table: "public.md_state", id: "state_id", label: "state_name", order: "state_name", statusColumn: "status" } },
    { key: "name", column: "city", type: "text", label: "City", required: true, max: nameMaxLength },
  ],
  unique: [{ fields: ["stateId", "name"], message: "This city already exists in the selected state." }],
  list: {
    joins: "LEFT JOIN public.md_state s ON s.state_id = t.state_id",
    select: `s.state_name AS "stateName"`,
    sortable: { name: "lower(t.city)", state: "lower(s.state_name)" },
    searchable: ["t.city", "s.state_name"], defaultSort: "name",
  },
};

/**
 * Vehicles of each type: our own (md_vehicle_details) + supplier vehicles (md_vendor_car_details). In branch mode only that branch's vehicles are counted
 * (so a branch never sees another branch's numbers); in Global mode all. The branch id comes from the server-side session, never from the request.
 */
const vehicleCountSql = (req) => {
  const branch = req.auth.scope.mode === config.scope.BRANCH ? ` AND v.company_details_id = ${Number(req.auth.scope.branchId)}` : "";
  const own = `(SELECT count(*) FROM public.md_vehicle_details v WHERE v.vehicle_type_id = t.vehicle_type_id${branch})`;
  const vendor = `(SELECT count(*) FROM public.md_vendor_car_details v WHERE v.vehicle_type_id = t.vehicle_type_id${branch})`;
  return { own, vendor };
};

const vehicleTypes = {
  slug: "vehicle-types", label: "Vehicle type",
  table: "public.md_vehicle_type", idColumn: "vehicle_type_id", statusColumn: "status", branchColumn: "company_details_id", roles: branchRoles,
  fields: [{ key: "name", column: "vehicle_type", type: "text", label: "Vehicle type", required: true, max: nameMaxLength }],
  unique: [{ fields: ["name"], message: "This vehicle type already exists." }],
  list: {
    select: (req) => {
      const { own, vendor } = vehicleCountSql(req);
      return `${own}::int AS "ownVehicles", ${vendor}::int AS "vendorVehicles", (${own} + ${vendor})::int AS "vehicleCount"`;
    },
    sortable: (req) => {
      const { own, vendor } = vehicleCountSql(req);
      return { name: "lower(t.vehicle_type)", vehicles: `(${own} + ${vendor})` };
    },
    searchable: ["t.vehicle_type"], defaultSort: "name",
  },
};

const dutyTypes = {
  slug: "duty-types", label: "Duty type",
  table: "public.md_duty_type_details", idColumn: "duty_type_details_id", statusColumn: "status", branchColumn: "company_details_id", roles: branchRoles,
  fields: [
    { key: "categoryId", column: "duty_type_category_id", type: "select", label: "Category", required: true, lookup: { table: "public.md_duty_type_category", id: "duty_type_category_id", label: "duty_type_category", order: "sequence" } },
    { key: "name", column: "duty_type_details", type: "text", label: "Duty type name", required: true, max: nameMaxLength },
    { key: "minHr", column: "min_hr", type: "digits", min: 1, max: 4, label: "Min. hours", nullIfEmpty: true },
    { key: "minKm", column: "min_km", type: "digits", min: 1, max: 5, label: "Min. KM", nullIfEmpty: true },
  ],
  unique: [{ fields: ["categoryId", "name"], message: "This duty type already exists in that category." }],
  list: {
    joins: "LEFT JOIN public.md_duty_type_category dc ON dc.duty_type_category_id = t.duty_type_category_id",
    select: `dc.duty_type_category AS "categoryName"`,
    sortable: { name: "lower(t.duty_type_details)", category: "dc.sequence" },
    searchable: ["t.duty_type_details", "dc.duty_type_category"], defaultSort: "category",
  },
};

const serviceTypes = {
  slug: "service-types", label: "Service type",
  table: "public.md_service_type_details", idColumn: "service_type_details_id", statusColumn: null, branchColumn: null, roles: sharedRoles,
  fields: [
    { key: "name", column: "service_type", type: "text", label: "Type of service", required: true, max: nameMaxLength },
    { key: "sacCode", column: "sac_code", type: "text", label: "SAC code", required: true, max: 20, upper: true, pattern: "^[A-Z0-9]+$", patternMessage: "SAC code can only have letters and digits." },
    { key: "amountPer", column: "amount_per", type: "percent", label: "Tax / amount %", required: true },
  ],
  unique: [{ fields: ["name"], message: "A service type with this name already exists." }],
  list: { sortable: { name: "lower(t.service_type)", sacCode: "t.sac_code", amountPer: "NULLIF(t.amount_per, '')::numeric" }, searchable: ["t.service_type", "t.sac_code"], defaultSort: "name" },
};

const banks = {
  slug: "banks", label: "Bank account",
  table: "public.md_bank_details", idColumn: "bank_details_id", statusColumn: "status", branchColumn: "company_details_id", roles: branchRoles,
  fields: [
    { key: "name", column: "bank_name", type: "text", label: "Bank name", required: true, max: nameMaxLength },
    { key: "bankBranch", column: "branch_name", type: "text", label: "Bank branch", required: true, max: nameMaxLength },
    { key: "branchCode", column: "branch_code", type: "text", label: "Branch code", required: true, max: 20, upper: true },
    { key: "accountTypeId", column: "bank_account_type_id", type: "select", label: "Account type", required: true, lookup: { table: "public.md_bank_account_type", id: "bank_account_type_id", label: "bank_account_type", order: "sequence" } },
    { key: "holderName", column: "account_holder_name", type: "text", label: "Account holder name", required: true, max: nameMaxLength },
    { key: "accountNo", column: "account_no", type: "digits", min: 9, max: 18, label: "Account number", required: true },
    { key: "ifscCode", column: "ifsc_code", type: "text", label: "IFSC code", required: true, max: 11, upper: true, pattern: "^[A-Z]{4}0[A-Z0-9]{6}$", patternMessage: "IFSC must be 11 characters: 4 letters, a 0, then 6 letters or digits (e.g. HDFC0002675)." },
    { key: "address", column: "address", type: "text", label: "Bank address", max: 300 },
  ],
  unique: [{ fields: ["accountNo"], message: "This account number is already saved." }],
  list: {
    joins: "LEFT JOIN public.md_bank_account_type bt ON bt.bank_account_type_id = t.bank_account_type_id",
    select: `bt.bank_account_type AS "accountType"`,
    sortable: { name: "lower(t.bank_name)", holderName: "lower(t.account_holder_name)", accountNo: "t.account_no", ifscCode: "t.ifsc_code", accountType: "bt.bank_account_type" },
    searchable: ["t.bank_name", "t.branch_name", "t.branch_code", "t.account_holder_name", "t.account_no", "t.ifsc_code", "t.address", "bt.bank_account_type"], defaultSort: "name",
  },
};

const labels = {
  slug: "labels", label: "Label",
  table: "public.md_labels_details", idColumn: "labels_details_id", statusColumn: "status", branchColumn: null, roles: sharedRoles,
  fields: [
    { key: "name", column: "labels_details", type: "text", label: "Label", required: true, max: nameMaxLength },
    { key: "color", column: "labels_color_id", type: "color", label: "Colour", required: true, palette: { table: "public.md_labels_color", id: "labels_color_id", name: "color_name", code: "color_code" } },
  ],
  unique: [{ fields: ["name"], message: "A label with this name already exists." }],
  list: {
    joins: "LEFT JOIN public.md_labels_color lc ON lc.labels_color_id = t.labels_color_id",
    select: `lc.color_name AS "colorName"`,
    sortable: { name: "lower(t.labels_details)", color: "lc.color_name" }, searchable: ["t.labels_details", "lc.color_name"], defaultSort: "name",
  },
};

const expenseHeads = {
  slug: "expense-heads", label: "Expense head",
  table: "public.md_expense_head_details", idColumn: "expense_head_details_id", statusColumn: "status", branchColumn: null, roles: sharedRoles,
  fields: [{ key: "name", column: "expense_head", type: "text", label: "Expense head", required: true, max: nameMaxLength }],
  unique: [{ fields: ["name"], message: "This expense head already exists." }],
  list: { sortable: { name: "lower(t.expense_head)" }, searchable: ["t.expense_head"], defaultSort: "name" },
};

const billingItems = {
  slug: "billing-items", label: "Billing item",
  table: "public.md_billing_item", idColumn: "billing_item_id", statusColumn: "status", branchColumn: null, roles: sharedRoles,
  fields: [{ key: "name", column: "billing_item", type: "text", label: "Billing item", required: true, max: nameMaxLength }],
  unique: [{ fields: ["name"], message: "This billing item already exists." }],
  list: { sortable: { name: "lower(t.billing_item)" }, searchable: ["t.billing_item"], defaultSort: "name" },
};

module.exports = { billingItems, states, cities, vehicleTypes, dutyTypes, serviceTypes, banks, labels, expenseHeads };
