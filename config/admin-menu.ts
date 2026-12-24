/**
 * THE one place that defines the admin portal's navigation. It drives:
 *   - the top bar menu (desktop dropdowns) and the mobile drawer,
 *   - the breadcrumbs of every page (trail = Home > group > section > page),
 *   - the title of the generic pages under app/(admin)/admin/(portal)/[...slug].
 * Add / rename / move a link here and all of them follow. Labels and structure come from the legacy
 * `admin_template.php` menu (Dashboard, Booking, Operations, Report, Master, Role Management).
 *
 * `module`     optional: slug of a table definition in config/admin-navigation.ts, so the generic page shows that table.
 * `permission` the legacy per-employee permission key. Not enforced yet (the permission module is a later step).
 */
import { looksLikeToken } from "@/lib/utils/idToken";
import { REPORT_SECTIONS } from "./reports";
import { BarChart3, Building2, CalendarCheck, CarFront, ClipboardList, Database, Landmark, Layers, LayoutDashboard, MapPin, Settings2, ShieldCheck, Truck, UsersRound, type LucideIcon } from "lucide-react";

export type RoleCode = "SUPERADMIN" | "ADMIN" | "EMPLOYEE" | "OTHER";

export interface MenuLink {
  label: string;
  href: string;
  module?: string;
  permission?: string;
  description?: string;
  /**
   * The page key in the backend's permission catalog (backend/config/permissions.js). The link shows for a user who has "<perm>.view"; the Superadmin sees everything.
   * A link WITHOUT `perm` is a screen that is not built yet: only the Superadmin sees it.
   */
  perm?: string;
}
/** A titled block of links inside a dropdown. `label` may be omitted when a group has only one block. */
export interface MenuSection {
  label?: string;
  /** Small icon beside the section title in the dropdown. */
  icon?: LucideIcon;
  links: MenuLink[];
}
export interface MenuGroup {
  key: string;
  label: string;
  icon: LucideIcon;
  /** A group that is itself a link (Dashboard) has `href` and no sections. */
  href?: string;
  sections?: MenuSection[];
  /** Wide dropdown laid out in several columns (many sections). */
  wide?: boolean;
}

export const HOME_HREF = "/admin/dashboard";

/** Status links: ["unpaid", "Unpaid Invoice"] under /admin/x/y -> { label, href: "/admin/x/y/unpaid" }. */
const list = (base: string, items: [slug: string, label: string][]): MenuLink[] => items.map(([slug, label]) => ({ label, href: `${base}/${slug}` }));

const duties = (base: string): MenuLink[] =>
  list(base, [["received", "Duty Slip Received"], ["unbilled", "Unbilled"], ["billed", "Billed"], ["all", "All"]]);
const invoices = (base: string, noun: string): MenuLink[] =>
  list(base, [["new", `Add ${noun} Invoice`], ["unpaid", "Unpaid Invoice"], ["paid", "Paid Invoice"], ["cancelled", "Cancelled Invoice"], ["all", "All Invoices"]]);
const payments = (base: string, add: string, noun: string): MenuLink[] =>
  list(base, [["new", add], ["unsettled", `Unsettled ${noun}`], ["settled", `Settled ${noun}`], ["cancelled", `Cancelled ${noun}`], ["all", `All ${noun}`]]);
const settlements = (base: string, noun: string): MenuLink[] =>
  list(base, [["new", `Create ${noun} Settlement`], ["settled", `Settled ${noun} Settlements`], ["cancelled", `Cancelled ${noun} Settlements`], ["all", `All ${noun} Settlements`]]);

export const adminMenu: MenuGroup[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, href: HOME_HREF },

  {
    key: "booking",
    label: "Booking",
    icon: CarFront,
    sections: [
      {
        label: "Bookings",
        icon: CalendarCheck,
        links: [
          { label: "New Booking", href: "/admin/booking/new", perm: "bookings", description: "Book a vehicle for a customer" },
          { label: "Upcoming", href: "/admin/booking/list/upcoming", perm: "upcoming-bookings", description: "Booked and allotted bookings of the next days" },
          ...list("/admin/booking/list", [["booked", "Booked"], ["allotted", "Allotted"], ["dispatched", "Dispatched"], ["cancelled", "Cancelled"], ["all", "All Bookings"]]).map((l) => ({ ...l, perm: "upcoming-bookings" })),
        ],
      },
      {
        label: "Booking Group",
        icon: Layers,
        links: [
          { label: "Group Booking", href: "/admin/booking/group", perm: "group-bookings", description: "Create a group for an event and upload its bookings from Excel" },
        ],
      },
    ],
  },

  {
    key: "operations",
    label: "Operations",
    icon: ClipboardList,
    wide: true,
    sections: [
      { label: "Sales – Duties", links: duties("/admin/operations/sales-duties").map((l) => (/\/(received|unbilled|billed|all)$/.test(l.href) ? { ...l, perm: "sales-duty-slips" } : l)) },
      { label: "Sales – Invoice", links: invoices("/admin/operations/sales-invoice", "Sales").map((l) => ({ ...l, perm: "sales-invoices" })) },
      { label: "Sales – Receipts", links: payments("/admin/operations/sales-receipts", "Add Sales Receipt", "Receipts").map((l) => ({ ...l, perm: "sales-receipts" })) },
      { label: "Sales – Settlement", links: settlements("/admin/operations/sales-settlement", "Sales").map((l) => ({ ...l, perm: "sales-settlements" })) },
      { label: "Purchase – Duties", links: duties("/admin/operations/purchase-duties").map((l) => (/\/(received|unbilled|billed|all)$/.test(l.href) ? { ...l, perm: "purchase-duty-slips" } : l)) },
      { label: "Purchase – Invoice", links: invoices("/admin/operations/purchase-invoice", "Purchase").map((l) => ({ ...l, perm: "purchase-invoices" })) },
      { label: "Purchase – Payment", links: payments("/admin/operations/purchase-payment", "Add Purchase Payment", "Payments").map((l) => ({ ...l, perm: "purchase-payments" })) },
      { label: "Purchase – Settlement", links: settlements("/admin/operations/purchase-settlement", "Purchase").map((l) => ({ ...l, perm: "purchase-settlements" })) },
    ],
  },

  {
    key: "report",
    label: "Report",
    icon: BarChart3,
    wide: true,
    sections: [
      ...REPORT_SECTIONS.map((s) => ({ label: s.label, links: s.reports.map((r) => ({ label: r.title, href: `/admin/report/${r.key}`, perm: s.perm, description: r.description })) })),
      {
        label: "Others",
        links: [
          { label: "Expense List", href: "/admin/report/expenses", module: "expenses", permission: "expence_list" },
          { label: "Suppliers / Vendor Rate Details", href: "/admin/report/vendor-rates", perm: "supplier-rate-view", description: "What a supplier charges, by city and vehicle" },
        ],
      },
    ],
  },

  {
    key: "master",
    label: "Master",
    icon: Database,
    wide: true,
    sections: [
      {
        label: "Customer",
        icon: UsersRound,
        links: [
          { label: "Customer Details", href: "/admin/master/customers", perm: "customers", description: "Companies you bill and their supplier link" },
        ],
      },
      {
        label: "Location",
        icon: MapPin,
        links: [
          { label: "State Details", href: "/admin/master/states", perm: "states" },
          { label: "City Details", href: "/admin/master/cities", perm: "cities" },
        ],
      },
      {
        label: "Vehicle",
        icon: CarFront,
        links: [
          { label: "Vehicle Type Details", href: "/admin/master/vehicle-types", perm: "vehicle-types" },
          { label: "Vehicle Details", href: "/admin/master/vehicles", perm: "vehicles", description: "Vehicles, drivers and document validity" },
        ],
      },
      {
        label: "Accounts",
        icon: Landmark,
        links: [
          { label: "Bank Account Details", href: "/admin/master/banks", perm: "banks" },
          { label: "Billing Items", href: "/admin/master/billing-items", perm: "billing-items" },
          { label: "Expense Heads", href: "/admin/master/expense-heads", perm: "expense-heads" },
        ],
      },
      {
        label: "Suppliers",
        icon: Truck,
        links: [
          { label: "Suppliers Details", href: "/admin/master/suppliers", perm: "suppliers", description: "Suppliers, their contacts and bank details" },
        ],
      },
      {
        label: "My Company",
        icon: Building2,
        links: [
          { label: "Branch Master", href: "/admin/master/companies", perm: "companies", description: "Branches (companies) of JK Travels" },
          { label: "Employee Details", href: "/admin/master/employees", perm: "employees", description: "Staff, roles and branch access" },
          { label: "Driver Details", href: "/admin/master/drivers", perm: "drivers", description: "Drivers, licences and duty hours" },
        ],
      },
      {
        label: "Others",
        icon: Settings2,
        links: [
          { label: "Labels", href: "/admin/master/labels", perm: "labels" },
          { label: "Duty Types", href: "/admin/master/duty-types", perm: "duty-types" },
          { label: "Service Types", href: "/admin/master/service-types", perm: "service-types" },
        ],
      },
    ],
  },

  {
    key: "role",
    label: "User Management",
    icon: ShieldCheck,
    sections: [{ links: [
      { label: "User Management", href: "/admin/role/users", perm: "users", description: "Users, lock / unlock accounts and reset passwords" },
      { label: "Audit Trail", href: "/admin/role/audit-trail", perm: "audit", description: "Everything every user does, and the system log" },
    ] }],
  },
];

/** Pages that exist but are not in the menu (opened from the avatar menu). They still get a title and breadcrumbs. */
export const adminExtraPages: { label: string; href: string; parents?: string[]; description?: string }[] = [
  { label: "Settings", href: "/admin/settings", description: "Your account and application preferences" },
  { label: "Change Password", href: "/admin/settings/change-password", parents: ["Settings"], description: "Choose a new password for your account" },
  { label: "Notifications", href: "/admin/notifications", description: "Alerts and reminders" },
];

/**
 * Pages opened from another page's buttons (not from the menu). They are shown under that menu link:
 * the menu item stays highlighted and the trail is Home > menu link > ...trail > page. First match wins (list the longest `href` first).
 */
const SUB_PAGES: { href: string; menuHref: string; trail: { label: string; href?: string }[] }[] = [
  { href: "/admin/master/division-rates", menuHref: "/admin/master/customers", trail: [{ label: "Divisions", href: "/admin/master/divisions" }, { label: "Rate" }] },
  { href: "/admin/master/divisions", menuHref: "/admin/master/customers", trail: [{ label: "Divisions" }] },
  { href: "/admin/master/supplier-rates", menuHref: "/admin/master/suppliers", trail: [{ label: "Rate" }] },
  { href: "/admin/master/supplier-rate-details", menuHref: "/admin/master/suppliers", trail: [{ label: "Rate Details" }] },
];
const subPageOf = (path: string) => SUB_PAGES.find((s) => path === s.href || path.startsWith(`${s.href}/`));

/**
 * Groups, sections and links this user may see: a link needs "<perm>.view"; the Superadmin ("*") sees everything, including screens that are not built yet
 * (links without `perm`). Empty sections / groups are dropped. The dashboard is for everybody.
 */
export const menuForUser = (permissions: readonly string[] | undefined): MenuGroup[] => {
  const all = Boolean(permissions?.includes("*"));
  const allowed = (l: MenuLink) => all || Boolean(l.perm && permissions?.includes(`${l.perm}.view`));
  return adminMenu
    .map((g) => (g.sections ? { ...g, sections: g.sections.map((s) => ({ ...s, links: s.links.filter(allowed) })).filter((s) => s.links.length) } : g))
    .filter((g) => g.href || g.sections?.length);
};

export interface Crumb {
  label: string;
  href?: string; // no href = plain text (a group/section heading, or the current page)
  /** URL path this crumb stands for (child pages only). A page can replace its label, e.g. "12" -> "Kolkata Branch" (see BreadcrumbProvider). */
  path?: string;
}
export interface PageInfo {
  title: string;
  description?: string;
  module?: string;
  crumbs: Crumb[]; // everything AFTER Home, the last one being the current page
}

/** Labels of the URL parts a child page may have. */
const CHILD_LABELS: Record<string, string> = { new: "Add", edit: "Edit", view: "View" };
const humanize = (segment: string) => decodeURIComponent(segment).replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const normalize = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/** Everything the layout needs to know about a path (null = not a known page; breadcrumbs then fall back to the URL). */
export function findPage(pathname: string): PageInfo | null {
  const path = normalize(pathname);

  if (path === HOME_HREF) return { title: "Dashboard", crumbs: [] };

  const sub = subPageOf(path);
  if (sub) {
    const menu = adminMenu.flatMap((g) => (g.sections ?? []).flatMap((s) => s.links)).find((l) => l.href === sub.menuHref);
    const crumbs: Crumb[] = [{ label: menu?.label ?? "Customer Details", href: sub.menuHref }];
    const exact = path === sub.href;
    sub.trail.forEach((t, i) => {
      const last = exact && i === sub.trail.length - 1;
      crumbs.push({ label: t.label, href: last ? undefined : t.href, path: last ? undefined : t.href });
    });
    // the page's own sub-pages (".../divisions/<id>/edit"): one crumb per extra URL part, as for any child page
    if (!exact) {
      let acc = sub.href;
      for (const part of path.slice(sub.href.length + 1).split("/")) {
        acc += `/${part}`;
        crumbs.push({ label: CHILD_LABELS[part] ?? (/^\d+$/.test(part) ? `#${part}` : looksLikeToken(part) ? "Details" : humanize(part)), path: acc });
      }
    }
    return { title: crumbs[crumbs.length - 1].label, crumbs };
  }

  for (const group of adminMenu) {
    for (const section of group.sections ?? []) {
      const link = section.links.find((l) => l.href === path);
      if (!link) continue;
      const crumbs: Crumb[] = [{ label: group.label }];
      if (section.label) crumbs.push({ label: section.label });
      crumbs.push({ label: link.label });
      return { title: link.label, description: link.description, module: link.module, crumbs };
    }
  }

  // A child page of a menu page (".../companies/new", ".../companies/12/edit"): the menu page's trail + one crumb per extra URL part.
  const parent = adminMenu
    .flatMap((g) => (g.sections ?? []).flatMap((s) => s.links.map((l) => ({ g, s, l }))))
    .filter(({ l }) => path.startsWith(`${l.href}/`))
    .sort((a, b) => b.l.href.length - a.l.href.length)[0];
  if (parent) {
    const crumbs: Crumb[] = [{ label: parent.g.label }];
    if (parent.s.label) crumbs.push({ label: parent.s.label });
    crumbs.push({ label: parent.l.label, href: parent.l.href });
    let acc = parent.l.href;
    for (const part of path.slice(parent.l.href.length + 1).split("/")) {
      acc += `/${part}`;
      crumbs.push({ label: CHILD_LABELS[part] ?? (/^\d+$/.test(part) ? `#${part}` : looksLikeToken(part) ? "Details" : humanize(part)), path: acc });
    }
    return { title: crumbs[crumbs.length - 1].label, crumbs };
  }

  const extra = adminExtraPages.find((p) => p.href === path);
  if (extra) {
    const crumbs: Crumb[] = [...(extra.parents ?? []).map((label) => ({ label })), { label: extra.label }];
    // a parent that is itself a page (Settings) becomes a link
    const first = crumbs[0];
    if (crumbs.length > 1) {
      const parent = adminExtraPages.find((p) => p.label === first.label);
      if (parent) first.href = parent.href;
    }
    return { title: extra.label, description: extra.description, crumbs };
  }
  return null;
}

/** Is `pathname` this menu link's page, or one of its child pages (".../new", ".../12/edit")? */
export const isPathActive = (pathname: string, href: string) => {
  const path = normalize(pathname);
  if (subPageOf(path)?.menuHref === href) return true;
  return path === href || path.startsWith(`${href}/`);
};

/** Is this menu group the one the current page belongs to? Child pages (Add / Edit) count, so the top-bar item stays highlighted. */
export const isGroupActive = (group: MenuGroup, pathname: string) => {
  if (group.href) return isPathActive(pathname, group.href);
  return (group.sections ?? []).some((s) => s.links.some((l) => isPathActive(pathname, l.href)));
};

/** "Sales – Invoice" -> { band: "Sales", name: "Invoice" }: wide dropdowns group such sections under one "Sales" heading. */
export const splitSectionLabel = (label?: string): { band?: string; name?: string } => {
  if (!label) return {};
  const [band, ...rest] = label.split(" – ");
  return rest.length ? { band, name: rest.join(" – ") } : { name: label };
};

/** A link that creates something (".../new") is shown as a highlighted action in the dropdown. */
export const isActionLink = (href: string) => href.endsWith("/new");

/** Every page path in the menu (used to pre-build the generic pages). */
export const allMenuPaths = (): string[] => [
  ...adminMenu.flatMap((g) => (g.sections ?? []).flatMap((s) => s.links.map((l) => l.href))),
  ...adminExtraPages.map((p) => p.href),
];
