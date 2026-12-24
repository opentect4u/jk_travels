/**
 * The reports of the Report menu (backend: services/reports/definitions.js). Each report opens at /admin/report/<key>; the permission is its group's
 * ("reports-sales" | "reports-purchase" | "reports-operations": view to open, export to download). Keep the keys in step with the backend.
 */
export type ReportGroup = "reports-sales" | "reports-purchase" | "reports-operations";
export interface ReportLink { key: string; title: string; perm: ReportGroup; description: string }

export const REPORT_SECTIONS: { label: string; perm: ReportGroup; reports: Omit<ReportLink, "perm">[] }[] = [
  {
    label: "Sales & receivables", perm: "reports-sales", reports: [
      { key: "sales-register", title: "Sales register", description: "Invoices of a period with GST, received and balance" },
      { key: "customer-outstanding", title: "Customer outstanding", description: "What each customer still owes" },
      { key: "receipts-register", title: "Receipts register", description: "Money received from customers" },
    ],
  },
  {
    label: "Purchase & payables", perm: "reports-purchase", reports: [
      { key: "purchase-register", title: "Purchase register", description: "Supplier invoices with GST, TDS, paid and balance" },
      { key: "supplier-outstanding", title: "Supplier outstanding", description: "What is still to be paid to each supplier" },
      { key: "payments-register", title: "Payments register", description: "Money paid to suppliers" },
      { key: "tds-report", title: "TDS deducted", description: "Supplier-wise TDS for the TDS return" },
      { key: "gst-summary", title: "GST summary", description: "GST on sales against GST on purchases, month-wise" },
    ],
  },
  {
    label: "Operations", perm: "reports-operations", reports: [
      { key: "booking-register", title: "Booking register", description: "Every booking with car, driver, supplier and value" },
      { key: "customer-business", title: "Customer-wise business", description: "Bookings, sales, purchase and margin per customer" },
      { key: "supplier-business", title: "Supplier-wise business", description: "Duties and purchase value per supplier" },
      { key: "vehicle-wise", title: "Vehicle-wise duties", description: "Own cars: duties, km and earnings" },
      { key: "driver-wise", title: "Driver-wise duties", description: "Own drivers: duties, days and km" },
      { key: "cancelled-bookings", title: "Cancelled bookings", description: "Who cancelled what, and why" },
      { key: "document-expiry", title: "Document expiry", description: "Vehicle papers and licences expiring soon" },
    ],
  },
];

export const REPORTS: ReportLink[] = REPORT_SECTIONS.flatMap((s) => s.reports.map((r) => ({ ...r, perm: s.perm })));
export const reportByKey = (key: string) => REPORTS.find((r) => r.key === key) ?? null;
