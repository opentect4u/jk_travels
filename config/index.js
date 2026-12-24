/**
 * GLOBAL CONFIGURATION - the single place for every tunable value in the backend.
 * Change a number here (or override it with the env var shown beside it) and the
 * whole backend follows. Nothing else in the code base hard-codes these values.
 */
require("dotenv").config();

const num = (value, fallback) => (value !== undefined && value !== "" && !Number.isNaN(Number(value)) ? Number(value) : fallback);
const bool = (value, fallback) => (value === undefined || value === "" ? fallback : ["1", "true", "yes"].includes(String(value).toLowerCase()));

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const env = process.env.NODE_ENV || "development";
const isProd = env === "production";

module.exports = {
  env,
  isProd,

  server: {
    port: num(process.env.PORT, 3001),
    /** Number of reverse proxies in front of the app (0 = none). Needed for a correct client IP. */
    trustProxy: num(process.env.TRUST_PROXY, 0),
    jsonBodyLimit: "10kb",
    /**
     * How long an idle keep-alive connection is kept open. Node's default (5 s) is SHORTER than what proxies assume, so the
     * Next.js /api proxy (and nginx / cPanel proxies) sometimes reuse a connection the server just closed -> "read ECONNRESET".
     * Keep this longer than any proxy's idle timeout; headersTimeout must be larger still.
     */
    keepAliveTimeoutMs: num(process.env.SERVER_KEEP_ALIVE_SEC, 65) * SECOND,
  },

  db: {
    host: process.env.PG_HOST,
    port: num(process.env.PG_PORT, 5432),
    user: process.env.PG_USER,
    password: process.env.PG_PASSWORD,
    database: process.env.PG_DATABASE,
    ssl: bool(process.env.PG_SSL, false),
    poolMax: num(process.env.PG_POOL_MAX, 10),
    schemaAuth: "auth",
  },

  auth: {
    /** Roles allowed to unlock a locked account. */
    unlockRoles: ["SUPERADMIN", "ADMIN"],

    /** Consecutive wrong passwords before the account is locked (admin must unlock). */
    maxFailedAttempts: num(process.env.AUTH_MAX_FAILED_ATTEMPTS, 5),

    /** "replace" = a new login signs the old device out, "deny" = a second login is refused. */
    singleSessionPolicy: process.env.AUTH_SINGLE_SESSION_POLICY || "replace",

    session: {
      idleTimeoutMs: num(process.env.AUTH_IDLE_TIMEOUT_MIN, 20) * MINUTE, // inactivity limit (20-25 min)
      absoluteTimeoutMs: num(process.env.AUTH_ABSOLUTE_TIMEOUT_HOURS, 8) * HOUR, // hard limit
      touchIntervalMs: num(process.env.AUTH_TOUCH_INTERVAL_SEC, 60) * SECOND, // last_seen_at written at most this often
      cleanupIntervalMs: num(process.env.AUTH_CLEANUP_INTERVAL_MIN, 15) * MINUTE,
      revokedRetentionMs: num(process.env.AUTH_REVOKED_RETENTION_MIN, 60) * MINUTE, // keep revoked rows briefly so the old device learns why
      idBytes: 32, // 256-bit session id
      csrfBytes: 32,
    },

    cookie: {
      // "__Host-" prefix = browser enforces Secure + Path=/ + no Domain (production only; needs HTTPS)
      name: isProd ? "__Host-jkt_sid" : "jkt_sid",
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
    },

    csrf: {
      headerName: "x-csrf-token",
      safeMethods: ["GET", "HEAD", "OPTIONS"],
    },

    captcha: {
      length: 5,
      ttlMs: num(process.env.AUTH_CAPTCHA_TTL_MIN, 3) * MINUTE,
      alphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", // no look-alikes (0/O, 1/I)
      width: 160,
      height: 48,
    },

    password: {
      /** Passwords must arrive RSA-encrypted; plain-text login requests are refused. */
      encryptionRequired: bool(process.env.AUTH_PASSWORD_ENCRYPTION_REQUIRED, true),
      /** PEM private key (use \n for newlines in .env). Dev: generated at start-up if empty. Production: required. */
      rsaPrivateKey: (process.env.AUTH_RSA_PRIVATE_KEY || "").replace(/\\n/g, "\n"),
      rsaModulusBits: 2048,
      payloadMaxAgeMs: 2 * MINUTE, // an encrypted payload older than this is rejected (anti-replay)
      maxLength: 100, // keeps the payload inside RSA-OAEP's size limit
      newPasswordMinLength: 8,
      scrypt: { N: 16384, r: 8, p: 1, keyLength: 64, saltBytes: 16 },
    },

    rateLimit: {
      // per IP, in-memory; protects the login/captcha endpoints from floods
      windowMs: num(process.env.AUTH_RATE_WINDOW_MIN, 10) * MINUTE,
      loginMax: num(process.env.AUTH_RATE_LOGIN_MAX, 30),
      captchaMax: num(process.env.AUTH_RATE_CAPTCHA_MAX, 60),
    },
  },

  /** Codes used by the legacy `md_employee_details` table. */
  legacy: {
    activeStatus: "1", // md_employee_details.status
    loginAllowed: "1", // md_employee_details.login_status
  },

  /** The four application roles (codes in public.md_roles.role_code). Use these constants, never string literals. */
  roles: {
    SUPERADMIN: "SUPERADMIN",
    ADMIN: "ADMIN",
    EMPLOYEE: "EMPLOYEE",
    OTHER: "OTHER",
  },

  /** Server-side pagination for every list/data table (see utils/listQuery.js). The frontend asks for page + pageSize + sort + search. */
  list: {
    defaultPageSize: 10,
    pageSizes: [10, 25, 50, 100], // the only page sizes the API accepts
    maxSearchLength: 100,
    maxSearchTerms: 5, // words in the search box, each must match
  },

  /** Simple masters built from one definition each (backend/masters/*). */
  masters: {
    /** Reference data shared by every branch (states, cities, labels...): only a Superadmin edits it. */
    sharedRoles: ["SUPERADMIN"],
    /** Data that can belong to one branch or be global (vehicle types, duty types...): an Admin can manage their own branch's records. */
    branchRoles: ["SUPERADMIN", "ADMIN"],
    nameMaxLength: 100,
  },

  /** Vehicle master (public.md_vehicle_details). */
  vehicle: {
    /** A document that ends within this many days is shown as "expiring soon". */
    expiryWarnDays: 30,
    maxLength: { owner: 100, chassis: 30, engine: 30, carNo: 15 },
    /** The six documents that have a validity date: form field, table column, label. (legacy column "polution" is a misspelling and is kept) */
    documents: [
      { key: "rc", field: "rcUpto", column: "rc_date", label: "RC" },
      { key: "roadTax", field: "roadTaxUpto", column: "road_tax", label: "Road tax" },
      { key: "pollution", field: "pollutionUpto", column: "polution", label: "Pollution" },
      { key: "cf", field: "cfUpto", column: "cf", label: "CF" },
      { key: "insurance", field: "insuranceUpto", column: "insurance", label: "Insurance" },
      { key: "permit", field: "permitUpto", column: "permit", label: "Road permit" },
    ],
    /** Uploaded files, one folder per kind under `upload.dir` (folder names are the legacy ones, so legacy files import as they are). Only the photo is required. */
    upload: {
      dir: "uploads/vehicles",
      groups: {
        image: [".jpg", ".jpeg", ".png", ".webp"],
        document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"],
      },
      kinds: {
        image: { column: "image", folder: "car_image", label: "Photo", group: "image", maxBytes: 1 * 1024 * 1024 },
        rc: { column: "rc_copy", folder: "rc", label: "RC copy", group: "document", maxBytes: 2 * 1024 * 1024 },
        roadTax: { column: "road_tax_attachment", folder: "road_tax", label: "Road tax copy", group: "document", maxBytes: 2 * 1024 * 1024 },
        pollution: { column: "polution_attachment", folder: "polution", label: "Pollution certificate", group: "document", maxBytes: 2 * 1024 * 1024 },
        cf: { column: "cf_attachment", folder: "cf", label: "CF certificate", group: "document", maxBytes: 2 * 1024 * 1024 },
        insurance: { column: "insurance_attachment", folder: "insurance", label: "Insurance copy", group: "document", maxBytes: 2 * 1024 * 1024 },
        permit: { column: "permit_attachment", folder: "permit", label: "Road permit copy", group: "document", maxBytes: 2 * 1024 * 1024 },
      },
    },
  },

  /** Customer master (public.md_company_customer_details). A customer belongs to one real branch; it may also be a supplier. */
  customer: {
    maxLength: { name: 100, email: 100, address: 500, phone: 10 },
  },

  /** Division master (public.md_company_customer_division_details). A division belongs to a customer and takes that customer's branch. */
  division: {
    maxLength: { name: 100, contactPerson: 100, email: 100, phone: 10 },
  },

  /**
   * Division addresses (public.md_company_customer_division_address_details): one billing address (GST / PAN) of a division per city.
   * Rules follow the division's branch (its customer's).
   */
  divisionAddress: {
    maxLength: { address: 500 },
    /** The GST certificate (optional). One folder under `upload.dir` (legacy folder name kept: assets/customer_details/gst). */
    upload: {
      dir: "uploads/division-addresses",
      groups: { document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: {
        gstAttach: { column: "gst_attach", folder: "gst", label: "GST certificate", group: "document", maxBytes: 2 * 1024 * 1024 },
        panAttach: { column: "pan_attach", folder: "pan", label: "PAN card", group: "document", maxBytes: 2 * 1024 * 1024 },
      },
    },
  },

  /**
   * Division guests (public.md_booking_passengers_master_details) and billing guests (public.md_booking_billing_guest_master_details): the people a
   * division has booked for / billed to before. The old app only listed and edited them (they are created from bookings).
   */
  divisionGuest: {
    maxLength: { name: 100, email: 100, address: 500, phone: 15 },
    phoneLength: { min: 8, max: 12 },
  },

  /**
   * Division car rate agreements (public.md_division_car_rate_agreement) with their rate sets (md_division_car_rate_details: one per city + vehicle type)
   * and duty charts (md_division_car_rate_chart_details: one row per duty type). An agreement belongs to a division and takes its branch.
   */
  /** Billing pattern (md_billing_patern) every new division / supplier rate set gets unless another is chosen: 1 = "Pan India Type". */
  billingPattern: { defaultId: 1 },

  divisionRate: {
    /** Largest amount / distance / hours accepted in a rate field (the columns are 32-bit integers). */
    maxAmount: 9_999_999,
    maxPerKm: 99_999.99,
    /** The signed agreement (optional). One folder under `upload.dir`; only the generated name is stored in the database. */
    upload: {
      dir: "uploads/division-rates",
      groups: { document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: { agreementCopy: { column: "agreement_copy", folder: "agreement", label: "Agreement copy", group: "document", maxBytes: 2 * 1024 * 1024 } },
    },
    /** Supporting documents of a contract: many per contract, one file per upload request. */
    maxDocumentsPerContract: 20,
    documentUpload: {
      dir: "uploads/division-rates",
      groups: { document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: { document: { column: "file_name", folder: "documents", label: "Document", group: "document", maxBytes: 5 * 1024 * 1024 } },
    },
  },

  /** Group booking: a group (event) of a customer division, its bookings uploaded from an Excel sheet. */
  groupBooking: {
    maxLength: { groupName: 100, remarks: 250, cancelReason: 250 },
    /** The group table lists the groups CREATED in a date frame: the last `defaultDays` days to begin with, at most `maxRangeDays` at a time. */
    defaultDays: 90,
    maxRangeDays: 366,
    candidateLimit: 30, // bookings offered when adding existing bookings to a group
    guestSlots: 3, // guest columns in the sheet (Guest 1 ... Guest 3)
    maxRows: 200, // booking rows in one upload
    upload: { maxBytes: 2 * 1024 * 1024, extensions: [".xlsx"] },
    listLimit: 50,
    activity: { created: "Group created", uploaded: "Bookings uploaded from Excel:", edited: "Group info edited", cancelled: "All bookings cancelled", added: "Bookings added to the group:", removed: "Bookings removed from the group:" },
  },

  /** Operations > Sales - Duties: bookings whose duty slip is back. */
  salesDuties: {
    defaultDays: 30, // the frame to begin with: the last 30 days
    receivedBillType: "1", // td_booking_details.sales_bill_type of a booking whose slip is received and which is not billed yet
    unbilledBillType: "2", // the duty is closed (sales value known) but not invoiced yet
    billedBillType: "3", // invoiced
    /** Close duty: the attachments (parking, toll, scanned duty slip, extra billing items) are stored under uploads/sales-duties. */
    maxBillingItems: 10, // extra billing items on one duty
    maxKm: 9_999_999_999, maxAmount: 9_999_999, // limits of the km / amount fields
    maxLength: { releasingPlace: 250, remarks: 250 },
    closeUpload: {
      dir: "uploads/sales-duties",
      groups: { file: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      // one file each; the extra billing items use item0 ... item9
      kinds: Object.fromEntries([
        ["parking", "Parking attachment"], ["toll", "Toll tax attachment"], ["slip", "Scanned duty slip"],
        ...Array.from({ length: 10 }, (_, n) => [`item${n}`, `Billing item ${n + 1} attachment`]),
      ].map(([k, label]) => [k, { folder: "files", group: "file", maxBytes: 1024 * 1024, label }])),
    },
    activity: { closed: "Booking sales close", edited: "Booking sales close edited", reopened: "Sales duty removed from unbilled" },
  },

  /** Operations > Sales - Invoice > Add Sales Invoice. */
  salesInvoices: {
    billingFrom: [
      // `company` is printed on the invoice (letterhead, GST / PAN / SAC, bank, signature). Fill in whatever is still empty; empty lines are simply not printed.
      {
        value: "1", code: "JKT", label: "From JK Travels - JKT",
        company: {
          name: "JK Travels", address: "203 Jodhpur Gardens, Kolkata - 700 045", phones: "9230623062 / 9831445511 / 9831445577", email: "bookings@jktravelsindia.com",
          gstin: "19AQWPM9540P1ZJ", pan: "AQWPM9540P", sac: "996412", note: "This Invoice is under reverse charge mechanism. Recipient of the Service will pay the amount under RCM.",
          bank: { name: "HDFC BANK", branch: "Jodhpur Park", type: "Current", holder: "JK Travels", number: "50200037906932", ifsc: "HDFC0002675" },
        },
      },
      {
        value: "2", code: "JKE", label: "From JK Enterprise - JKE",
        company: { name: "JK Enterprise", address: "", phones: "", email: "", gstin: "", pan: "", sac: "996412", note: "", bank: { name: "", branch: "", type: "", holder: "", number: "", ifsc: "" } },
      },
    ],
    defaultDays: 30, // the date frame the filters begin with
    maxRows: 300, // bookings shown by one search
    maxBookings: 100, // bookings on one invoice
    maxExtraRows: 40, // custom rows, taxes, discounts ... on one invoice
    maxAmount: 99_999_999, maxQty: 9_999_999, maxPercent: 100,
    maxLength: { description: 250, poNumber: 100, notes: 500, guestName: 150, guestAddress: 500, guestPhone: 30, guestPan: 20, guestGstin: 20 },
    numberDigits: 9, // JKT + 2627 + 000004085
    gstPresets: [{ key: "gst", label: "CGST 9% + SGST 9%", taxes: [["CGST", 9], ["SGST", 9]] }, { key: "igst", label: "IGST 18%", taxes: [["IGST", 18]] }],
    homeState: "West Bengal", // an address in this state is taxed CGST + SGST, any other state IGST
    activity: { created: "Sales invoice created", cancelled: "Sales invoice cancelled", viewed: "Viewed and printed", downloaded: "PDF downloaded", edited: "Invoice edited", bookingAdded: "Added to invoice", bookingTaken: "Taken off invoice", emailed: "Invoice emailed to", attached: "Attachment added:", detached: "Attachment removed:", opened: "Attachment opened:", dispatched: "Invoice dispatched", tracked: "Dispatch update:" },
    dispatch: { modes: ["Courier", "Speed post", "By hand", "Other"], maxLength: { courier: 100, tracking: 60, person: 100, remarks: 300 } },
    /** Supporting files of an invoice: many per invoice, one file per upload request. */
    attachmentUpload: { dir: "uploads/sales-invoices", groups: { file: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] }, kinds: { file: { folder: "files", group: "file", maxBytes: 2 * 1024 * 1024, label: "Attachment" } } },
    maxAttachments: 20, // live attachments on one invoice
    maxTitle: 100,
    email: { maxRecipients: 5, maxSubject: 150, maxMessage: 1000 },
  },

  /** Operations > Purchase - Invoice > Add Purchase Invoice: a supplier's bill for closed purchase duties (the supplier's GST / TDS settings come from their address for the city). */
  purchaseInvoices: {
    prefix: "PJKT", numberDigits: 8, // PJKT + 2627 + 00000493
    maxRows: 300, // duties shown by one search
    maxBookings: 100, // duties on one invoice
    maxAmount: 99_999_999,
    homeStateCode: 19, // West Bengal: GST of a supplier in this state is split CGST + SGST, anywhere else IGST
    homeStateName: "West Bengal", printCompanyName: "J.K. TRAVELS", // the "To" block of the printed invoice (address, phones, GST, PAN come from the JKT company of the sales invoice)
    maxLength: { supplierInvoiceNo: 50, description: 250, notes: 500 },
    maxExtraRows: 40, maxQty: 9_999_999, maxPercent: 100, defaultDays: 30,
    gstPresets: [{ key: "gst", label: "CGST 9% + SGST 9%", taxes: [["CGST", 9], ["SGST", 9]] }, { key: "igst", label: "IGST 18%", taxes: [["IGST", 18]] }],
    attachmentUpload: { dir: "uploads/purchase-invoices", groups: { file: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] }, kinds: { attachment: { folder: "files", group: "file", maxBytes: 1024 * 1024, label: "Supplier invoice" } } },
    activity: { created: "Purchase invoice created", cancelled: "Purchase invoice cancelled", viewed: "Viewed and printed", downloaded: "PDF downloaded", emailed: "Invoice emailed to" },
    email: { maxRecipients: 5, maxSubject: 150, maxMessage: 1000 },
  },

  /** Operations > Sales - Receipts: money received from a customer (matched with invoices later by a sales settlement). */
  salesReceipts: {
    numberDigits: 8, // MJKT + 2627 + 00000301
    maxAmount: 99_999_999,
    maxLength: { chqTxnNo: 50, remarks: 500 },
    // the old payment type / mode master tables are archived, so the lists live here (the ids are the old ones: stored receipts keep their meaning)
    paymentTypes: [{ value: 1, label: "Advance" }, { value: 2, label: "On Account" }, { value: 3, label: "Invoice Wise" }],
    paymentModes: [{ value: 1, label: "Cash" }, { value: 2, label: "Cheque" }, { value: 3, label: "NEFT / RTGS" }, { value: 4, label: "UPI" }],
    cashModeId: 1, // cash has no cheque / transaction number, date or bank
    attachmentUpload: { dir: "uploads/sales-receipts", groups: { file: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] }, kinds: { attachment: { folder: "files", group: "file", maxBytes: 1024 * 1024, label: "Transaction attachment" } } },
    activity: { created: "Receipt created", edited: "Receipt edited", cancelled: "Receipt cancelled", viewed: "Viewed and printed", opened: "Attachment opened", downloaded: "PDF downloaded", emailed: "Receipt emailed to" },
    email: { maxRecipients: 5, maxSubject: 150, maxMessage: 1000 },
  },

  /** Operations > Purchase - Payment: money paid to a supplier (settled later against purchase invoices). */
  purchasePayments: {
    prefix: "PPJKT", numberDigits: 8, // PPJKT + 2627 + 00000449 (continues the legacy numbers)
    maxAmount: 99_999_999,
    maxLength: { chqTxnNo: 50, remarks: 500 },
    paymentTypes: [{ value: 1, label: "Advance" }, { value: 2, label: "On Account" }, { value: 3, label: "Invoice Wise" }],
    paymentModes: [{ value: 1, label: "Cash" }, { value: 2, label: "Cheque" }, { value: 3, label: "NEFT / RTGS" }, { value: 4, label: "UPI" }],
    cashModeId: 1, // cash has no cheque / transaction number, date or bank
    attachmentUpload: { dir: "uploads/purchase-payments", groups: { file: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] }, kinds: { attachment: { folder: "files", group: "file", maxBytes: 1024 * 1024, label: "Transaction attachment" } } },
    activity: { created: "Payment created", edited: "Payment edited", cancelled: "Payment cancelled", viewed: "Viewed and printed", opened: "Attachment opened", downloaded: "PDF downloaded", emailed: "Payment advice emailed to" },
    email: { maxRecipients: 5, maxSubject: 150, maxMessage: 1000 },
  },

  /** Operations > Sales - Settlement: unsettled receipts + unpaid invoices of one customer, closed with TDS and an adjustment. */
  salesSettlements: {
    numberDigits: 8, // SJKT + 2627 + 00000201
    maxRows: 300, // invoices / receipts offered by one search
    maxPicked: 100, // invoices (or receipts) in one settlement
    maxAmount: 99_999_999,
    maxLength: { remarks: 500 },
    activity: { created: "Settlement created", cancelled: "Settlement cancelled", viewed: "Viewed and printed", downloaded: "PDF downloaded", emailed: "Settlement emailed to" },
    email: { maxRecipients: 5, maxSubject: 150, maxMessage: 1000 },
  },

  /** Operations > Purchase - Settlement: unsettled payments + unpaid purchase invoices of one supplier, closed with a discount. */
  purchaseSettlements: {
    prefix: "PSJKT", numberDigits: 8, // PSJKT + 2627 + 00000275 (continues the legacy numbers)
    maxRows: 300, maxPicked: 100, maxAmount: 99_999_999,
    maxLength: { remarks: 500 },
    activity: { created: "Settlement created", cancelled: "Settlement cancelled", viewed: "Viewed and printed", downloaded: "PDF downloaded", emailed: "Settlement emailed to" },
    email: { maxRecipients: 5, maxSubject: 150, maxMessage: 1000 },
  },

  /** Operations > Purchase - Duties: the same stages as the sales side, for bookings that run on a supplier's car (booking_car_type 2). */
  purchaseDuties: {
    defaultDays: 30,
    receivedBillType: "1", // td_booking_details.purchase_bill_type: slip received, not closed yet
    unbilledBillType: "2", // the duty is closed (purchase value known) but not invoiced yet
    billedBillType: "3", // invoiced
    supplierCarType: "2", // td_booking_details.booking_car_type of a booking on a supplier's car
    maxBillingItems: 10, maxKm: 9_999_999_999, maxAmount: 9_999_999,
    maxLength: { releasingPlace: 250, remarks: 250 },
    closeUpload: {
      dir: "uploads/purchase-duties",
      groups: { file: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: Object.fromEntries([
        ["parking", "Parking attachment"], ["toll", "Toll tax attachment"], ["slip", "Scanned duty slip"],
        ...Array.from({ length: 10 }, (_, n) => [`item${n}`, `Billing item ${n + 1} attachment`]),
      ].map(([k, label]) => [k, { folder: "files", group: "file", maxBytes: 1024 * 1024, label }])),
    },
    activity: { closed: "Purchase duty close", edited: "Purchase duty close edited", reopened: "Purchase duty removed from unbilled" },
  },

  /** Upcoming bookings screen (Booking > Bookings > Upcoming): the booked / allotted bookings inside a date frame, with row actions. */
  /** Dashboard (services/dashboard.service.js): every widget is shown only to a user who may open the screen it points to. */
  dashboard: {
    overdueInvoiceDays: 30, // a live sales invoice older than this with a balance is "overdue"
    slipOverdueDays: 1, // a dispatched trip that ended more than this many days ago and has no duty slip yet
    expiryWarnDays: 30, // vehicle / driver documents expiring within this many days
    trendPastDays: 13, trendAheadDays: 7, // the bookings chart: today - 13 .. today + 7
    salesMonths: 6, // the sales vs purchase chart: this month and the 5 before
    todayTrips: 10, topCustomers: 5, activityRows: 6,
    refreshSeconds: 60, // the screen reloads itself this often
    // the "Latest activity" feed: real changes, failed sign-ins and server errors (5xx); not page views, clicks, scope switches or form mistakes
    activityTypes: ["CREATE", "UPDATE", "DELETE", "LOGIN_FAILED", "ERROR"],
    activityHideUpdateModules: ["auth"], // e.g. "chose the working mode (Global / branch)"
    activityHidePathEnds: ["preview", "price"], // POSTs that only calculate (invoice preview, duty price) change nothing
  },
  upcomingBookings: {
    /** The default date frame is today + (days - 1): 2 = today and tomorrow. */
    defaultDays: 2,
    /** Longest date frame the list accepts (days), so one request cannot pull years of bookings. */
    maxRangeDays: 366, // a whole financial year (the date picker's This FY / Previous FY); the list is paged, so a long frame still returns one page at a time
    /** Each filter (customer, division, supplier, group, city, vehicle type, guest name, guest number) takes several values; this many at most per filter. */
    maxFilterValues: 50,
    maxGuestFilterLength: 100,
    /** td_booking_details.status values: what the list shows, what a cancelled booking gets. */
    statuses: [{ value: "2", label: "Booked" }, { value: "3", label: "Allotted" }],
    /** The tabs of the screen: each shows these td_booking_details.status values (null = every status except cancelled). The first is the default. */
    tabs: [
      /** `range` = the dates a tab opens with, in months from the current month: from = first day of (month + fromMonths), or today when fromMonths is null; to = last day of (month + toMonths). */
      { value: "upcoming", label: "Upcoming", statuses: ["2", "3"], range: { fromMonths: null, toMonths: 3 } },
      { value: "booked", label: "Booked", statuses: ["2"], range: { fromMonths: -4, toMonths: 1 } },
      { value: "allotted", label: "Allotted", statuses: ["3"], range: { fromMonths: -4, toMonths: 1 } },
      { value: "dispatched", label: "Dispatched", statuses: ["4"], range: { fromMonths: -4, toMonths: 1 } },
      { value: "cancelled", label: "Cancelled", statuses: ["8"], range: { fromMonths: -4, toMonths: 1 } }, // not specified by the client: same as Booked / Allotted / Dispatched
      { value: "all", label: "All", statuses: null, range: { fromMonths: -4, toMonths: 1 } }, // every status except Cancelled (that has its own tab); dates not specified by the client: same as Booked / Allotted / Dispatched
    ],
    /** Excel / PDF download of the filtered list: at most this many bookings, and the status names of the file. */
    download: { maxRows: 5000, statusLabels: { 2: "Booked", 3: "Allotted", 4: "Dispatched", 5: "Dispatched", 6: "Dispatched", 7: "Dispatched", 8: "Cancelled" } },
    cancelledStatus: "8",
    /** td_booking_details.status of a dispatched booking. */
    dispatchedStatus: "4",
    /** td_booking_details.status once the signed duty slip is back: the booking moves on to Sales - Duties > Duty Slip Received. */
    slipReceivedStatus: "5",
    /** At most this many extra people can be added to one confirmation. */
    maxOtherRecipients: 10,
    /** The closing lines of the vehicle and driver details message (customer / guests). */
    vehicleFooter: ["Regards JK TRAVELS.", "9230623062 / 9831445511 / 9831445577"],
    /** The closing lines of the guest details message (supplier / driver). */
    detailsFooter: ["Regards", "JK TRAVELS.", "9230623062 / 9831445511 / 9831445577"],
    /** The closing lines of the booking confirmation message. */
    confirmationFooter: ["Vehicle and driver details will be sent to you before the pickup time.", "", "Regards JK TRAVELS.", "9230623062 / 9831445511 / 9831445577"],
    /** Colour code: the car must leave the garage at (reporting time - "start from garage before"). Within this many minutes before that = yellow, past it = red. */
    soonMinutes: 120,
    /** A booking can only be dispatched from this many minutes before its garage-out time (it can still be dispatched after that time). */
    dispatchBeforeMinutes: 60,
    /** The clock the dispatch times are compared with (the bookings are made for India). */
    timezone: "Asia/Kolkata",
    /** The list re-asks the server this often, so the colours change while the page stays open. */
    refreshSeconds: 60,
    maxLength: { cancelReason: 500, placard: 60 },
    activity: {
      cancelled: "Booking cancelled", labels: "Labels changed", remarks: "Remarks changed", guestAdded: "Guest added", guestRemoved: "Guest removed",
      allotOwn: "Own vehicle allotted:", changeDriver: "Driver changed on own vehicle:", reallotOwn: "Own vehicle re-allotted:", reallotSupplier: "Supplier re-allotted:", allotCleared: "Allotment cleared", dispatched: "Booking dispatched", confirmationSent: "Booking confirmation sent to", detailsSent: "Guest details sent to", vehicleSent: "Vehicle and driver details sent to", dispatchCancelled: "Dispatch cancelled", slipReceived: "Duty slip received", slipReceivedCancelled: "Duty slip received cancelled", supplierParts: "Vehicle and driver set for supplier", allotSupplier: "Supplier allotted:", detailsNeeded: "Vehicle and driver details are still needed", unconfirmed: "Booking unconfirmed", confirmed: "Booking confirmed", clonedFrom: "Created as a copy of booking", clonedTo: "Booking copied to", dutySlip: "Duty slip printed", placard: "Placard printed",
    },
  },

  /** Booking person master (public.md_booking_person_details): the people of a customer division who make bookings. */
  bookingPerson: {
    maxLength: { name: 100, email: 100 },
    phoneDigits: { min: 8, max: 12 }, // landlines with the area code are allowed, as in the old app
    maxPeoplePerSave: 20,
  },

  /** New Booking (public.td_booking_details and its child tables). */
  booking: {
    maxLength: { personName: 100, guestName: 100, email: 100, externalId: 50, address: 500, shortAddress: 150, flightTrain: 50, remarks: 1000 },
    phoneDigits: { min: 8, max: 12 },
    maxGuests: 10,
    /** Start date window: 1 year back to 1 year ahead of today. */
    startDateWindow: { pastMonths: 12, futureMonths: 12 },
    /** Longest booking span in days (a Local duty is saved as one booking per day, so this also caps how many bookings one save can create). */
    maxDays: 61, // the end date is at most start date + 60 days (61 days counting both)
    /** Local-type duty categories (md_duty_type_category) are saved as ONE BOOKING PER DAY; the other categories as one booking from start to end date. */
    onePerDayCategoryIds: [1],
    /** How many name suggestions the typing boxes get. */
    suggestLimit: { person: 200, guest: 30, address: 15 }, // address = previous reporting / drop addresses offered per kind
    defaultDropTime: "23:59",
    /** Rates typed on the booking (stored on that booking only, the masters are never touched): non-negative, at most this value, at most this many decimals. */
    rateInput: { max: 1000000, decimals: 2 },
    /** What a booking gets for the fields the rate card normally supplies, when the division has no rate for the choice (allowances 0; the times match the rate card defaults). */
    noRateDefaults: { earlyStartTime: "06:00:00", nightAllowanceTime: "22:00:00" },
    newStatus: "2", // td_booking_details.status of a freshly created booking
    billTo: [{ value: "1", label: "Company / Customer" }, { value: "2", label: "Personal" }],
    bookingTypes: [{ value: "1", label: "Confirmed booking" }, { value: "2", label: "Unconfirmed booking" }],
    activityNew: "Created as a new booking",
    /** Documents of a booking: many per booking, one file per upload request. */
    maxDocumentsPerBooking: 10,
    /** A document can only be attached by the person who created the booking, within this many minutes (there is no booking edit screen yet). */
    attachWindowMinutes: 60,
    documentUpload: {
      dir: "uploads/bookings",
      groups: { document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: { document: { column: "file_name", folder: "documents", label: "Document", group: "document", maxBytes: 5 * 1024 * 1024 } },
    },
  },

  /** Supplier master (public.md_vendor_details): vehicle / driver suppliers, with their bank details. A supplier belongs to one real branch and may also be a customer. */
  supplier: {
    maxLength: { name: 100, owner: 100, email: 100, bankText: 100, branchCode: 20, ifsc: 11, address: 300 },
    accountNoDigits: { min: 9, max: 18 },
  },

  /** Supplier addresses (public.md_vendor_address_details): billing address, GST / PAN / TDS details of a supplier per city. Rules follow the supplier's branch. */
  supplierAddress: {
    maxLength: { address: 500 },
    maxPercent: 99, // the old form allowed two digits for GST % and TDS %
    /** The GST certificate (optional). One folder under `upload.dir`; only the generated name is stored in the database. */
    upload: {
      dir: "uploads/supplier-addresses",
      groups: { document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: {
        gstAttach: { column: "gst_attach", folder: "gst", label: "GST certificate", group: "document", maxBytes: 2 * 1024 * 1024 },
        panAttach: { column: "pan_attach", folder: "pan", label: "PAN card", group: "document", maxBytes: 2 * 1024 * 1024 },
      },
    },
  },

  /** Supplier vehicles (public.md_vendor_car_details): the cars a supplier provides, by vehicle type and registration number. Rules follow the supplier's branch. */
  supplierVehicle: {
    /** Registration number length (the old app allowed a bare last-4-digits number as well as the full one). */
    numberLength: { min: 4, max: 12 },
    /** A supplier cannot have two vehicles of the same type whose numbers end the same way (the old app's duplicate check). */
    duplicateSuffix: 4,
  },

  /** Supplier drivers (public.md_vendor_driver_details): the drivers a supplier provides. Rules follow the supplier's branch. */
  supplierDriver: {
    maxLength: { name: 100 },
  },

  /**
   * Supplier rate agreements (public.md_vendor_car_rate_agreement) with their rate sets (md_vendor_car_rate_details: one per city + vehicle type)
   * and duty charts (md_vendor_car_rate_chart_details). The same structure as the division agreements, but held by a supplier: what the supplier charges us.
   */
  supplierRate: {
    maxAmount: 9_999_999,
    maxPerKm: 99_999.99,
    upload: {
      dir: "uploads/supplier-rates",
      groups: { document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: { agreementCopy: { column: "agreement_copy", folder: "agreement", label: "Agreement copy", group: "document", maxBytes: 2 * 1024 * 1024 } },
    },
    /** Supporting documents of a contract: many per contract, one file per upload request. */
    maxDocumentsPerContract: 20,
    documentUpload: {
      dir: "uploads/supplier-rates",
      groups: { document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"] },
      kinds: { document: { column: "file_name", folder: "documents", label: "Document", group: "document", maxBytes: 5 * 1024 * 1024 } },
    },
  },

  /** Driver master (public.md_driver_details). */
  driver: {
    /** A licence that ends within this many days is shown as "expiring soon". */
    licenceWarnDays: 30,
    maxLength: { name: 100, email: 100, address: 500, phone: 10, dlNo: 30, aadharNo: 12, panNo: 10, voterIdNo: 20, money: 12, authLetterNo: 50 },
    /** Uploaded files, one folder per kind under `upload.dir`. Photo and licence are required when adding a driver. */
    upload: {
      dir: "uploads/drivers",
      groups: {
        image: [".jpg", ".jpeg", ".png", ".webp"],
        document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"],
      },
      kinds: {
        image: { column: "image", folder: "image", label: "Photo", group: "image", maxBytes: 1 * 1024 * 1024 },
        dl: { column: "dl", folder: "dl", label: "Driving licence", group: "document", maxBytes: 2 * 1024 * 1024 },
        aadhar: { column: "aadhar", folder: "aadhar", label: "Aadhar", group: "document", maxBytes: 2 * 1024 * 1024 },
        pan: { column: "pan", folder: "pan", label: "PAN card", group: "document", maxBytes: 2 * 1024 * 1024 },
        voterId: { column: "voter_id", folder: "voter_id", label: "Voter ID card", group: "document", maxBytes: 2 * 1024 * 1024 },
        authLetter: { column: "auth_letter", folder: "auth_letter", label: "Authorised letter", group: "document", maxBytes: 2 * 1024 * 1024 },
      },
    },
  },

  /** Employee master (public.md_employee_details). */
  employee: {
    /** The only role that may change an employee code after it was generated. */
    codeEditRoles: ["SUPERADMIN"],
    /** Employee code: 3 digits, incremental (next = highest + 1). */
    codeMin: 100,
    codeMax: 999,
    maxLength: { name: 100, email: 100, address: 500, phone: 10, aadharNo: 12, panNo: 10, voterIdNo: 20 },
    /**
     * Uploaded files, one folder per kind under `upload.dir`. Only the stored file name goes into the database column.
     * `group` picks the allowed extensions; `maxBytes` is checked per kind.
     */
    upload: {
      dir: "uploads/employees",
      groups: {
        image: [".jpg", ".jpeg", ".png", ".webp"],
        document: [".pdf", ".jpg", ".jpeg", ".png", ".webp"],
      },
      kinds: {
        image: { column: "image", folder: "image", label: "Photo", group: "image", maxBytes: 1 * 1024 * 1024 },
        signature: { column: "signature", folder: "signature", label: "Signature", group: "image", maxBytes: 1 * 1024 * 1024 },
        aadhar: { column: "aadhar", folder: "aadhar", label: "Aadhar", group: "document", maxBytes: 2 * 1024 * 1024 },
        pan: { column: "pan", folder: "pan", label: "PAN card", group: "document", maxBytes: 2 * 1024 * 1024 },
        voterId: { column: "voter_id", folder: "voter_id", label: "Voter ID card", group: "document", maxBytes: 2 * 1024 * 1024 },
      },
    },
  },

  /** Branch master (public.md_company_details). */
  branch: {
    codeMinLength: 2,
    codeMaxLength: 3, // legacy form limit
    maxLength: { name: 100, type: 50, code: 3, mobile: 20, email: 100, address: 500, gstNo: 15, panNo: 10, msmeNo: 30 },
    /** GST / PAN attachments (stored on disk, only the generated file name is saved in the database). */
    upload: {
      dir: "uploads/branches", // relative to the backend folder
      maxFileBytes: num(process.env.BRANCH_UPLOAD_MAX_MB, 2) * 1024 * 1024,
      /** Allowed extensions and the content type each is served with. (No svg/doc: they can carry scripts.) */
      types: { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" },
    },
  },

  /**
   * Branch scope. After login the user works GLOBALLY or inside ONE branch (a row of public.md_company_details),
   * and every list / report / master is filtered by that choice until they switch.
   */
  scope: {
    GLOBAL: "GLOBAL",
    BRANCH: "BRANCH",
    /** Roles that may work in global mode (and see every branch). */
    globalRoles: ["SUPERADMIN"],
    /** Roles that always see the chooser after login, even if only one branch exists. Everyone else with exactly one branch goes straight in. */
    alwaysChooseRoles: ["SUPERADMIN"],
    /** company_details_id stored on a master record to mean "global" (visible in every branch). Real branches must never use this id. */
    globalBranchId: 0,
  },

  /** Event names written to auth.login_history. */
  events: {
    LOGIN_SUCCESS: "LOGIN_SUCCESS",
    LOGIN_FAILED: "LOGIN_FAILED",
    LOGIN_BLOCKED: "LOGIN_BLOCKED",
    CAPTCHA_FAILED: "CAPTCHA_FAILED",
    ACCOUNT_LOCKED: "ACCOUNT_LOCKED",
    ACCOUNT_UNLOCKED: "ACCOUNT_UNLOCKED",
    SESSION_REPLACED: "SESSION_REPLACED",
    LOGOUT: "LOGOUT",
    PASSWORD_CHANGED: "PASSWORD_CHANGED",
    SCOPE_SELECTED: "SCOPE_SELECTED",
    EMPLOYEE_CREATED: "EMPLOYEE_CREATED",
    EMPLOYEE_UPDATED: "EMPLOYEE_UPDATED",
  },

  /** Reasons stored in auth.sessions.revoke_reason. */
  revokeReasons: {
    LOGOUT: "LOGOUT",
    NEW_LOGIN: "NEW_LOGIN",
    PASSWORD_CHANGED: "PASSWORD_CHANGED",
    USER_DEACTIVATED: "USER_DEACTIVATED",
    ACCOUNT_LOCKED: "ACCOUNT_LOCKED",
  },

  /** Per-user permissions: see config/permissions.js (the catalog of screens and operations). */
  permissions: require("./permissions"),

  /** User management screen (public.md_user): who may list the users, lock / unlock them and reset their password. */
  userManagement: {
    /** Optional note a Superadmin can give when locking an account (kept in the login history and the audit trail). */
    maxLockNoteLength: 200,
  },

  /**
   * Audit trail + system log (public.td_audit_trail). Every user action and every error the server returns is stored with the user, the time and the IP.
   * Rows are never deleted, only soft deleted. Switched off while the automated tests run (node --test sets NODE_TEST_CONTEXT) so they do not fill the real table;
   * the audit tests turn it on with AUDIT_ENABLED=1.
   */
  audit: {
    enabled: bool(process.env.AUDIT_ENABLED, !process.env.NODE_TEST_CONTEXT),
    /** The action flags stored in td_audit_trail.action_type (the table has a CHECK with the same list). */
    actions: { LOGIN: "LOGIN", LOGOUT: "LOGOUT", LOGIN_FAILED: "LOGIN_FAILED", CLICK: "CLICK", VIEW: "VIEW", EDIT: "EDIT", CREATE: "CREATE", UPDATE: "UPDATE", DELETE: "DELETE", ERROR: "ERROR", SYSTEM: "SYSTEM" },
    levels: { INFO: "INFO", WARN: "WARN", ERROR: "ERROR" },
    /** What the browser may report about itself (the rest are written by the server). */
    clientActions: ["CLICK", "VIEW", "EDIT"],
    /** Who may open the audit trail screen and soft delete its records. */
    /** Requests that are never written to the trail (polling / the trail's own plumbing). */
    skipPaths: ["/api/health", "/api/audit/events", "/api/auth/captcha", "/api/auth/session", "/api/auth/public-key"],
    /** Written by the sign-in code itself (with the right user and event), so the generic request logger only adds their ERRORS. */
    authPaths: ["/api/auth/login", "/api/auth/logout", "/api/auth/change-password", "/api/auth/scope", "/api/users"],
    /** GET requests that ARE recorded (they open a file); every other GET is just a screen refresh. */
    viewPathSuffixes: ["/file", "/pan-file"],
    /** Words used in the narration for the first part of an API path. */
    moduleLabels: {
      employees: "employee", suppliers: "supplier", "supplier-rates": "supplier rate", "supplier-rate-view": "supplier rate view", customers: "customer", divisions: "division",
      "division-rates": "division rate", "booking-persons": "booking person", bookings: "booking", "booking-list": "booking", "group-bookings": "group booking", drivers: "driver", vehicles: "vehicle", branches: "branch", masters: "master", roles: "role", auth: "account", audit: "audit trail",
    },
    maxLabelLength: 120,
    maxPathLength: 300,
    maxEventsPerRequest: 20,
    maxErrorDetailLength: 4000,
    deleteReasonMinLength: 5,
    deleteReasonMaxLength: 300,
  },
};
