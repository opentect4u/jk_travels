/**
 * Admin portal modules. Derived from the legacy booking app / database
 * (booking_*, company_customer_*, vendor_*, division_car_rate_*, masters...).
 * Add a module here and it automatically gets a sidebar entry and an
 * /admin/<slug> list page (see app/(admin)/admin/(portal)/[module]).
 */
export interface AdminModule {
  slug: string;
  label: string;
  description: string;
  columns: { key: string; label: string }[];
}

export interface AdminNavGroup {
  label: string;
  modules: AdminModule[];
}

const col = (key: string, label: string) => ({ key, label });

export const adminNav: AdminNavGroup[] = [
  {
    label: "Bookings",
    modules: [
      { slug: "bookings", label: "Bookings", description: "All bookings and duty details", columns: [col("id", "Booking #"), col("customer", "Customer"), col("service", "Service"), col("date", "Date"), col("status", "Status")] },
      { slug: "booking-groups", label: "Booking Groups", description: "Grouped bookings", columns: [col("id", "Group #"), col("customer", "Customer"), col("bookings", "Bookings")] },
      { slug: "duty-slips", label: "Duty Slips", description: "Duty slips for completed trips", columns: [col("id", "Slip #"), col("booking", "Booking"), col("driver", "Driver"), col("date", "Date")] },
    ],
  },
  {
    label: "Accounts",
    modules: [
      { slug: "sales-invoices", label: "Sales Invoices", description: "Invoices raised to customers", columns: [col("id", "Invoice #"), col("customer", "Customer"), col("amount", "Amount"), col("date", "Date"), col("status", "Status")] },
      { slug: "purchase-invoices", label: "Purchase Invoices", description: "Invoices received from vendors", columns: [col("id", "Invoice #"), col("vendor", "Vendor"), col("amount", "Amount"), col("date", "Date"), col("status", "Status")] },
      { slug: "payments", label: "Payments", description: "Sales and purchase payments", columns: [col("id", "Payment #"), col("party", "Party"), col("amount", "Amount"), col("mode", "Mode"), col("date", "Date")] },
      { slug: "settlements", label: "Settlements", description: "Sales and purchase settlements", columns: [col("id", "Settlement #"), col("party", "Party"), col("amount", "Amount"), col("date", "Date")] },
      { slug: "expenses", label: "Expenses", description: "Expense entries", columns: [col("id", "Expense #"), col("head", "Head"), col("amount", "Amount"), col("date", "Date")] },
    ],
  },
  {
    label: "Customers",
    modules: [
      { slug: "companies", label: "Companies", description: "Customer companies", columns: [col("name", "Company"), col("city", "City"), col("contact", "Contact")] },
      { slug: "divisions", label: "Divisions", description: "Company divisions and addresses", columns: [col("name", "Division"), col("company", "Company"), col("city", "City")] },
      { slug: "billing-guests", label: "Billing Guests", description: "Guests billed under a division", columns: [col("name", "Guest"), col("division", "Division"), col("mobile", "Mobile")] },
    ],
  },
  {
    label: "Suppliers",
    modules: [
      { slug: "vendors", label: "Vendors", description: "Vehicle suppliers", columns: [col("name", "Vendor"), col("city", "City"), col("contact", "Contact")] },
      { slug: "vendor-vehicles", label: "Vendor Vehicles", description: "Vehicles supplied by vendors", columns: [col("number", "Vehicle #"), col("vendor", "Vendor"), col("type", "Type")] },
      { slug: "vendor-drivers", label: "Vendor Drivers", description: "Drivers supplied by vendors", columns: [col("name", "Driver"), col("vendor", "Vendor"), col("mobile", "Mobile")] },
    ],
  },
  {
    label: "Fleet",
    modules: [
      { slug: "vehicles", label: "Vehicles", description: "Own vehicles", columns: [col("number", "Vehicle #"), col("type", "Type"), col("fuel", "Fuel")] },
      { slug: "drivers", label: "Drivers", description: "Own drivers", columns: [col("name", "Driver"), col("mobile", "Mobile"), col("licence", "Licence")] },
    ],
  },
  {
    label: "Rates",
    modules: [
      { slug: "customer-rates", label: "Customer Rates", description: "Rate agreements and charts per division", columns: [col("agreement", "Agreement"), col("division", "Division"), col("valid", "Valid till")] },
      { slug: "vendor-rates", label: "Vendor Rates", description: "Rate agreements and charts per vendor", columns: [col("agreement", "Agreement"), col("vendor", "Vendor"), col("valid", "Valid till")] },
    ],
  },
  {
    label: "Masters",
    modules: [
      { slug: "cities", label: "Cities", description: "City master", columns: [col("name", "City"), col("state", "State")] },
      { slug: "states", label: "States", description: "State master", columns: [col("name", "State")] },
      { slug: "vehicle-types", label: "Vehicle Types", description: "Vehicle type master", columns: [col("name", "Type")] },
      { slug: "service-types", label: "Service Types", description: "Service and duty type master", columns: [col("name", "Service type")] },
      { slug: "billing-items", label: "Billing Items", description: "Billing items and patterns", columns: [col("name", "Item"), col("pattern", "Pattern")] },
      { slug: "banks", label: "Bank Details", description: "Company bank accounts", columns: [col("bank", "Bank"), col("account", "Account"), col("type", "Type")] },
    ],
  },
  {
    label: "Settings",
    modules: [
      { slug: "employees", label: "Employees", description: "Staff accounts and branches", columns: [col("name", "Name"), col("role", "Role"), col("branch", "Branch")] },
      { slug: "permissions", label: "Permissions", description: "Per-employee module permissions", columns: [col("employee", "Employee"), col("modules", "Modules")] },
    ],
  },
];

export const adminModules = adminNav.flatMap((g) => g.modules);

export const getAdminModule = (slug: string) => adminModules.find((m) => m.slug === slug);
