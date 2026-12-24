"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, BadgeIndianRupee, Building2, CalendarClock, CalendarPlus, CarFront, CheckCircle2, ClipboardCheck, Clock, FileSpreadsheet, FileText, History, Lock,
  Plus, ReceiptIndianRupee, RefreshCw, Route, ShieldAlert, Truck, UserRound, Wallet, XCircle, type LucideIcon,
} from "lucide-react";
import { useSession } from "@/lib/admin/auth";
import { useCan } from "@/lib/admin/permissions";
import { useDashboard, type DashboardData, type TodayTrip } from "@/lib/admin/dashboard";
import { BookingsChart, MoneyChart } from "./DashboardCharts";
import { cn } from "@/lib/utils/cn";

type Can = ReturnType<typeof useCan>;
const inr = (n: number | undefined) => `₹${Math.round(n ?? 0).toLocaleString("en-IN")}`;
const n0 = (n: number | undefined) => (n ?? 0).toLocaleString("en-IN");
const longDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

// ---- building blocks -----------------------------------------------------------------------------------------------------------------

function Card({ title, icon: Icon, action, children, className }: { title: string; icon?: LucideIcon; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl bg-white p-5 ring-1 ring-slate-200", className)}>
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">{Icon && <Icon className="size-4 text-brand" aria-hidden />}{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

const MoreLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand hover:underline">{children}<ArrowRight className="size-3.5" aria-hidden /></Link>
);

const TONE = {
  red: { dot: "bg-red-500", chip: "bg-red-50 text-red-700 ring-red-200", icon: "bg-red-50 text-red-600" },
  amber: { dot: "bg-amber-500", chip: "bg-amber-50 text-amber-800 ring-amber-200", icon: "bg-amber-50 text-amber-600" },
  blue: { dot: "bg-brand", chip: "bg-blue-50 text-blue-700 ring-blue-200", icon: "bg-blue-50 text-brand" },
  slate: { dot: "bg-slate-400", chip: "bg-slate-100 text-slate-700 ring-slate-200", icon: "bg-slate-100 text-slate-600" },
};
type Tone = keyof typeof TONE;

/** One figure of the "today" strip. A strip tile can be a link to the list behind it. */
function Tile({ label, value, hint, icon: Icon, tone = "slate", href }: { label: string; value: ReactNode; hint?: string; icon: LucideIcon; tone?: Tone; href?: string }) {
  const body = (
    <>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", TONE[tone].icon)}><Icon className="size-5" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-medium text-slate-500">{label}</span>
        <span className="block text-2xl font-bold tabular-nums leading-tight text-slate-900">{value}</span>
        {hint && <span className="block truncate text-[11px] text-slate-500">{hint}</span>}
      </span>
    </>
  );
  const cls = "flex min-w-0 items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200";
  return href ? <Link href={href} className={cn(cls, "transition hover:ring-brand/40 hover:shadow-sm")}>{body}</Link> : <div className={cls}>{body}</div>;
}

// ---- what needs doing ----------------------------------------------------------------------------------------------------------------

interface Task { key: string; tone: Tone; icon: LucideIcon; title: string; detail: string; count: number; amount?: number; href: string; action: string }

/** The work waiting for this user, most urgent first. Only what their role covers and only what is not zero. */
function tasksOf(d: DashboardData, can: Can): Task[] {
  const p = d.pipeline ?? {}, r = d.receivables ?? {}, y = d.payables ?? {}, s = d.settings;
  const t: (Task | false)[] = [
    !!p.bookedPast && { key: "bookedPast", tone: "red", icon: XCircle, title: "Trip date passed, still not allotted", detail: "Allot a car or cancel these bookings.", count: p.bookedPast, href: "/admin/booking/list/booked", action: "Allot" },
    !!p.bookedSoon && { key: "bookedSoon", tone: "red", icon: CalendarClock, title: "To allot for today and tomorrow", detail: "Give these bookings a car and a driver.", count: p.bookedSoon, href: "/admin/booking/list/booked", action: "Allot" },
    !!r.overdue && { key: "overdue", tone: "red", icon: AlertTriangle, title: `Invoices unpaid for over ${s.overdueInvoiceDays} days`, detail: "Follow up with these customers for payment.", count: r.overdue, amount: r.overdueBalance, href: "/admin/operations/sales-invoice/unpaid", action: "Follow up" },
    !!d.documents?.expired && { key: "docsExpired", tone: "red", icon: ShieldAlert, title: "Vehicle / driver documents expired", detail: "Renew them before the car or driver goes on duty.", count: d.documents.expired, href: can("reports-operations") ? "/admin/report/document-expiry" : "/admin/master/vehicles", action: "Check" },
    !!p.allottedDue && { key: "allottedDue", tone: "amber", icon: Truck, title: "Allotted, trip day reached, not dispatched", detail: "Dispatch them and send the details to the guest and driver.", count: p.allottedDue, href: "/admin/booking/list/allotted", action: "Dispatch" },
    !!p.slipLate && { key: "slipLate", tone: "amber", icon: Clock, title: "Trip over, duty slip not received", detail: `Finished more than ${s.slipOverdueDays} day${s.slipOverdueDays === 1 ? "" : "s"} ago. Collect the duty slip.`, count: p.slipLate, href: "/admin/booking/list/dispatched", action: "Collect" },
    !!d.documents?.expiring && { key: "docsExpiring", tone: "amber", icon: ShieldAlert, title: `Documents expiring within ${s.expiryWarnDays} days`, detail: "Plan the renewals.", count: d.documents.expiring, href: can("reports-operations") ? "/admin/report/document-expiry" : "/admin/master/vehicles", action: "Check" },
    !!d.lockedUsers && { key: "locked", tone: "amber", icon: Lock, title: "User accounts locked", detail: "Locked after 5 wrong passwords. Unlock if genuine.", count: d.lockedUsers, href: "/admin/role/users", action: "Review" },
    !!p.salesToClose && { key: "salesToClose", tone: "blue", icon: ClipboardCheck, title: "Duty slips to close (sales)", detail: "Enter the trip as it ran to get the customer's price.", count: p.salesToClose, href: "/admin/operations/sales-duties/received", action: "Close" },
    !!p.purchaseToClose && { key: "purchaseToClose", tone: "blue", icon: ClipboardCheck, title: "Duty slips to close (purchase)", detail: "Work out what the supplier is owed for each trip.", count: p.purchaseToClose, href: "/admin/operations/purchase-duties/received", action: "Close" },
    !!p.salesToBill && { key: "salesToBill", tone: "blue", icon: FileText, title: "Closed duties to invoice", detail: "Make the customer's sales invoice.", count: p.salesToBill, amount: p.salesToBillValue, href: can("sales-invoices", "add") ? "/admin/operations/sales-invoice/new" : "/admin/operations/sales-duties/unbilled", action: "Invoice" },
    !!p.purchaseToBill && { key: "purchaseToBill", tone: "blue", icon: FileSpreadsheet, title: "Closed supplier duties to bill", detail: "Book the supplier's purchase invoice.", count: p.purchaseToBill, amount: p.purchaseToBillValue, href: can("purchase-invoices", "add") ? "/admin/operations/purchase-invoice/new" : "/admin/operations/purchase-duties/unbilled", action: "Bill" },
    !!r.receiptsToSettle && { key: "receipts", tone: "blue", icon: ReceiptIndianRupee, title: "Receipts not settled", detail: "Match money received with the customer's invoices.", count: r.receiptsToSettle, href: can("sales-settlements", "add") ? "/admin/operations/sales-settlement/new" : "/admin/operations/sales-receipts/unsettled", action: "Settle" },
    !!y.paymentsToSettle && { key: "payments", tone: "blue", icon: Wallet, title: "Payments not settled", detail: "Match supplier payments with their invoices.", count: y.paymentsToSettle, href: can("purchase-settlements", "add") ? "/admin/operations/purchase-settlement/new" : "/admin/operations/purchase-payment/unsettled", action: "Settle" },
  ];
  return t.filter((x): x is Task => !!x);
}

function TaskList({ tasks }: { tasks: Task[] }) {
  if (!tasks.length) return (
    <div className="grid place-items-center gap-2 rounded-xl bg-emerald-50 px-4 py-10 text-center">
      <CheckCircle2 className="size-8 text-emerald-600" aria-hidden />
      <p className="text-sm font-semibold text-emerald-800">All clear. Nothing is waiting for you right now.</p>
    </div>
  );
  return (
    <ul className="divide-y divide-slate-100">
      {tasks.map((t) => (
        <li key={t.key}>
          <Link href={t.href} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-slate-50">
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TONE[t.tone].icon)}><t.icon className="size-4.5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-900">{t.title}</span>
              <span className="block text-xs text-slate-500">{t.detail}{t.amount ? <> · <b className="font-semibold text-slate-700">{inr(t.amount)}</b></> : null}</span>
            </span>
            <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums ring-1", TONE[t.tone].chip)}>{n0(t.count)}</span>
            <span className="hidden shrink-0 items-center gap-1 text-xs font-semibold text-brand group-hover:underline sm:inline-flex">{t.action}<ArrowRight className="size-3.5" aria-hidden /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---- today's trips -------------------------------------------------------------------------------------------------------------------

const STATUS: Record<string, { label: string; cls: string }> = {
  "2": { label: "Booked", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  "3": { label: "Allotted", cls: "bg-blue-50 text-blue-700 ring-blue-200" },
  "4": { label: "Dispatched", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
};

function Trips({ trips }: { trips: NonNullable<DashboardData["todayTrips"]> }) {
  if (!trips.rows.length) return <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">No trips go out today.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {trips.rows.map((t: TodayTrip) => {
        const st = STATUS[t.status] ?? STATUS["4"];
        return (
          <li key={t.id} className="flex gap-3 py-2.5">
            <span className={cn("w-12 shrink-0 pt-0.5 text-sm font-bold tabular-nums", t.alert === "late" ? "text-red-600" : t.alert === "soon" ? "text-amber-600" : "text-slate-900")} title={t.dispatchAt ? `Garage out ${t.dispatchAt.slice(11)}` : undefined}>
              {t.reportingTime?.slice(0, 5) ?? "--:--"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-slate-900">{t.customer}</span>
                <span className={cn("shrink-0 rounded-full px-2 py-px text-[11px] font-semibold ring-1", st.cls)}>{st.label}</span>
                {t.alert === "late" && <span className="shrink-0 text-[11px] font-semibold text-red-600">Late</span>}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {[t.guestName && `${t.guestName}${t.guestCount > 1 ? ` +${t.guestCount - 1}` : ""}`, t.city, t.vehicleType, t.branch].filter(Boolean).join(" · ")}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {t.carNo || t.driverName ? [t.carNo, t.driverName, t.supplier].filter(Boolean).join(" · ") : <span className="text-amber-700">No car allotted yet</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// ---- the flow of work ----------------------------------------------------------------------------------------------------------------

interface Step { label: string; help: string; value?: number; amount?: number; href: string; perm: string }

/** Booking to money: every step of the application in order, with what waits at each. Steps outside the user's role are shown greyed, so everyone sees the whole picture. */
function Flow({ title, steps, can }: { title: string; steps: Step[]; can: Can }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
        {steps.map((s, i) => {
          const allowed = can(s.perm) && s.value !== undefined;
          const inner = (
            <>
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><span className="grid size-4.5 place-items-center rounded-full bg-slate-100 text-[10px] text-slate-600">{i + 1}</span>{s.label}</span>
              {allowed ? (
                <span className="mt-1 block text-xl font-bold tabular-nums text-slate-900">{n0(s.value)}{s.amount ? <span className="ml-1.5 text-xs font-semibold text-slate-500">{inr(s.amount)}</span> : null}</span>
              ) : (
                <span className="mt-1 flex items-center gap-1 text-xs text-slate-400"><Lock className="size-3" aria-hidden />Not in your role</span>
              )}
              <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{s.help}</span>
            </>
          );
          const cls = "block h-full rounded-xl p-3 ring-1";
          return (
            <li key={s.label} className="min-w-0">
              {allowed ? <Link href={s.href} className={cn(cls, "bg-white ring-slate-200 hover:ring-brand/50 hover:shadow-sm")}>{inner}</Link> : <div className={cn(cls, "bg-slate-50 ring-slate-100")}>{inner}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function flows(d: DashboardData) {
  const p = d.pipeline ?? {}, r = d.receivables ?? {}, y = d.payables ?? {};
  const sales: Step[] = [
    { label: "Booked", help: "Waiting for a car and driver", value: p.booked, href: "/admin/booking/list/booked", perm: "upcoming-bookings" },
    { label: "Allotted", help: "Car given, to dispatch", value: p.allotted, href: "/admin/booking/list/allotted", perm: "upcoming-bookings" },
    { label: "Dispatched", help: "On the trip, duty slip awaited", value: p.dispatched, href: "/admin/booking/list/dispatched", perm: "upcoming-bookings" },
    { label: "Slip received", help: "Close the duty to price it", value: p.salesToClose, href: "/admin/operations/sales-duties/received", perm: "sales-duty-slips" },
    { label: "Closed", help: "Ready to invoice", value: p.salesToBill, amount: p.salesToBillValue, href: "/admin/operations/sales-duties/unbilled", perm: "*" }, // shown to whoever the backend gave the figure (duty slips or invoices right)
    { label: "Invoiced, unpaid", help: "Collect the payment", value: r.unpaid, amount: r.balance, href: "/admin/operations/sales-invoice/unpaid", perm: "sales-invoices" },
    { label: "Receipt to settle", help: "Match it with invoices", value: r.receiptsToSettle, href: "/admin/operations/sales-receipts/unsettled", perm: "sales-receipts" },
  ];
  const purchase: Step[] = [
    { label: "Slip received", help: "Close the supplier's duty", value: p.purchaseToClose, href: "/admin/operations/purchase-duties/received", perm: "purchase-duty-slips" },
    { label: "Closed", help: "Ready for the supplier's bill", value: p.purchaseToBill, amount: p.purchaseToBillValue, href: "/admin/operations/purchase-duties/unbilled", perm: "*" },
    { label: "Billed, unpaid", help: "To pay the supplier", value: y.unpaid, amount: y.balance, href: "/admin/operations/purchase-invoice/unpaid", perm: "purchase-invoices" },
    { label: "Payment to settle", help: "Match it with their bills", value: y.paymentsToSettle, href: "/admin/operations/purchase-payment/unsettled", perm: "purchase-payments" },
  ];
  return { sales, purchase };
}

// ---- money ---------------------------------------------------------------------------------------------------------------------------

function Figure({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "red" }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 p-3">
      <p className="truncate text-xs text-slate-500">{label}</p>
      <p className={cn("truncate text-lg font-bold tabular-nums", tone === "red" ? "text-red-600" : "text-slate-900")}>{value}</p>
      {sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}

// ---- the screen ----------------------------------------------------------------------------------------------------------------------

export function Dashboard() {
  const session = useSession().data;
  const can = useCan();
  const q = useDashboard(!!session?.user.role);
  const d = q.data;

  const quick = [
    can("bookings", "add") && { label: "New booking", href: "/admin/booking/new", icon: CalendarPlus },
    can("sales-invoices", "add") && { label: "Sales invoice", href: "/admin/operations/sales-invoice/new", icon: FileText },
    can("sales-receipts", "add") && { label: "Receipt", href: "/admin/operations/sales-receipts/new", icon: ReceiptIndianRupee },
    can("purchase-payments", "add") && { label: "Supplier payment", href: "/admin/operations/purchase-payment/new", icon: Wallet },
  ].filter((x): x is { label: string; href: string; icon: LucideIcon } => !!x);

  const scopeLabel = d ? (d.scope.mode === "GLOBAL" ? "All branches" : d.scope.branchName ?? "Your branch") : session?.scope?.mode === "GLOBAL" ? "All branches" : "";
  const updated = q.dataUpdatedAt ? new Date(q.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "";

  return (
    <div className="space-y-5">
      {/* greeting + quick actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">{greeting()}, {session?.user.name?.split(" ")[0] ?? ""}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
            {d && <span>{longDate(d.today)}</span>}
            {scopeLabel && <><span aria-hidden>·</span><span className="inline-flex items-center gap-1"><Building2 className="size-3.5" aria-hidden />{scopeLabel}</span></>}
            {session?.user.roleName && <><span aria-hidden>·</span><span className="inline-flex items-center gap-1"><UserRound className="size-3.5" aria-hidden />{session.user.roleName}</span></>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {quick.map((a) => (
            <Link key={a.href} href={a.href} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-brand">
              <Plus className="size-4" aria-hidden />{a.label}
            </Link>
          ))}
          <button type="button" onClick={() => void q.refetch()} disabled={q.isFetching} className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-slate-500 hover:bg-slate-100" title="Reloads by itself every minute">
            <RefreshCw className={cn("size-3.5", q.isFetching && "animate-spin")} aria-hidden />{updated ? `Updated ${updated}` : "Refresh"}
          </button>
        </div>
      </div>

      {q.isPending && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-100" />)}</div>}
      {q.isError && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700 ring-1 ring-red-200">{q.error.message} <button type="button" onClick={() => void q.refetch()} className="ml-2 underline">Try again</button></p>}
      {d && <Body d={d} can={can} />}
    </div>
  );
}

function Body({ d, can }: { d: DashboardData; can: Can }) {
  const p = d.pipeline, r = d.receivables, y = d.payables;
  const tasks = tasksOf(d, can);
  const f = flows(d);
  const anyFlow = p || r || y;
  const nothing = !anyFlow && !d.documents && !d.fleet && !d.activity && d.lockedUsers === null;

  if (nothing) return (
    <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200">
      <p className="text-sm text-slate-600">Your role does not include any of the work screens yet. Use the menu above to open the pages you have, or ask your administrator for access.</p>
    </div>
  );

  const ops = p?.startToday !== undefined;
  return (
    <>
      {/* today at a glance */}
      {(ops || d.fleet) && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {ops && <Tile label="Trips today" value={n0(p?.startToday)} hint={`${n0(p?.startTomorrow)} tomorrow`} icon={Route} tone="blue" href="/admin/booking/list/upcoming" />}
          {ops && <Tile label="On the road now" value={n0(p?.onRoad)} hint="Running today" icon={CarFront} tone="blue" />}
          {ops && <Tile label="To allot (today, tomorrow)" value={n0(p?.bookedSoon)} hint={p?.bookedSoon ? "Needs a car" : "All allotted"} icon={CalendarClock} tone={p?.bookedSoon ? "red" : "slate"} href="/admin/booking/list/booked" />}
          {ops && <Tile label="Cancelled today" value={n0(p?.cancelledToday)} icon={XCircle} tone="slate" href="/admin/booking/list/cancelled" />}
          {d.fleet && <Tile label="Own cars busy today" value={<>{n0(d.fleet.vehiclesBusy)}<span className="text-sm font-semibold text-slate-400"> / {n0(d.fleet.vehicles)}</span></>} hint={`${n0(Math.max(d.fleet.vehicles - d.fleet.vehiclesBusy, 0))} free`} icon={Truck} />}
          {d.fleet && <Tile label="Own drivers busy today" value={<>{n0(d.fleet.driversBusy)}<span className="text-sm font-semibold text-slate-400"> / {n0(d.fleet.drivers)}</span></>} hint={`${n0(Math.max(d.fleet.drivers - d.fleet.driversBusy, 0))} free`} icon={UserRound} />}
        </div>
      )}

      {/* what to do now + today's trips */}
      <div className="grid gap-5 xl:grid-cols-5">
        <Card title="Needs your attention" icon={AlertTriangle} className="xl:col-span-3"
          action={tasks.length ? <span className="text-xs text-slate-500">Most urgent first</span> : undefined}>
          <TaskList tasks={tasks} />
        </Card>
        {d.todayTrips && (
          <Card title={`Today's trips (${d.todayTrips.total})`} icon={Route} className="xl:col-span-2" action={<MoreLink href="/admin/booking/list/upcoming">All upcoming</MoreLink>}>
            <Trips trips={d.todayTrips} />
            {d.todayTrips.total > d.todayTrips.rows.length && <p className="mt-2 text-xs text-slate-500">Showing the first {d.todayTrips.rows.length} by garage-out time.</p>}
          </Card>
        )}
      </div>

      {/* the whole flow, step by step */}
      {anyFlow && (
        <Card title="How the work flows: from booking to money" icon={History}>
          <div className="space-y-4">
            <Flow title="Customer side (sales)" steps={f.sales} can={(page) => page === "*" || can(page)} />
            <Flow title="Supplier side (purchase)" steps={f.purchase} can={(page) => page === "*" || can(page)} />
          </div>
        </Card>
      )}

      {/* money */}
      {(r || y) && (
        <div className="grid gap-5 lg:grid-cols-2">
          {r && (r.balance !== undefined || r.monthReceived !== undefined) && (
            <Card title="Money to receive (customers)" icon={BadgeIndianRupee} action={can("reports-sales") ? <MoreLink href="/admin/report/customer-outstanding">Outstanding report</MoreLink> : undefined}>
              <div className="grid grid-cols-2 gap-3">
                {r.monthInvoiced !== undefined && <Figure label="Invoiced this month" value={inr(r.monthInvoiced)} sub={`${n0(r.monthInvoices)} invoice${r.monthInvoices === 1 ? "" : "s"}`} />}
                {r.monthReceived !== undefined && <Figure label="Received this month" value={inr(r.monthReceived)} />}
                {r.balance !== undefined && <Figure label="Still to receive" value={inr(r.balance)} sub={`${n0(r.unpaid)} unpaid invoice${r.unpaid === 1 ? "" : "s"}`} />}
                {r.overdueBalance !== undefined && <Figure label={`Overdue (over ${d.settings.overdueInvoiceDays} days)`} value={inr(r.overdueBalance)} sub={`${n0(r.overdue)} invoice${r.overdue === 1 ? "" : "s"}`} tone={r.overdueBalance ? "red" : undefined} />}
              </div>
            </Card>
          )}
          {y && (y.balance !== undefined || y.monthPaid !== undefined) && (
            <Card title="Money to pay (suppliers)" icon={Wallet} action={can("reports-purchase") ? <MoreLink href="/admin/report/supplier-outstanding">Outstanding report</MoreLink> : undefined}>
              <div className="grid grid-cols-2 gap-3">
                {y.monthInvoiced !== undefined && <Figure label="Purchase billed this month" value={inr(y.monthInvoiced)} sub={`${n0(y.monthInvoices)} invoice${y.monthInvoices === 1 ? "" : "s"}`} />}
                {y.monthPaid !== undefined && <Figure label="Paid this month" value={inr(y.monthPaid)} />}
                {y.balance !== undefined && <Figure label="Still to pay" value={inr(y.balance)} sub={`${n0(y.unpaid)} unpaid invoice${y.unpaid === 1 ? "" : "s"}`} />}
                {p?.purchaseToBillValue !== undefined && <Figure label="Closed duties, not billed yet" value={inr(p.purchaseToBillValue)} sub={`${n0(p.purchaseToBill)} dut${p.purchaseToBill === 1 ? "y" : "ies"}`} />}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* trends */}
      {(d.bookingTrend || d.moneyTrend || d.topCustomers) && (
        <div className="grid gap-5 xl:grid-cols-3">
          {d.bookingTrend && <Card title="Bookings per day (last 2 weeks, next 7 days)" icon={CalendarClock}><BookingsChart data={d.bookingTrend} today={d.today} /></Card>}
          {d.moneyTrend && <Card title="Invoiced per month" icon={BadgeIndianRupee}><MoneyChart data={d.moneyTrend.months} sales={d.moneyTrend.sales} purchase={d.moneyTrend.purchase} /></Card>}
          {d.topCustomers && (
            <Card title="Top customers this month" icon={Building2} action={can("reports-operations") ? <MoreLink href="/admin/report/customer-business">Report</MoreLink> : undefined}>
              {d.topCustomers.length ? (
                <ol className="space-y-3">
                  {d.topCustomers.map((c) => (
                    <li key={c.customer} className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2 text-sm"><span className="truncate font-medium text-slate-800">{c.customer}</span><span className="shrink-0 text-xs tabular-nums text-slate-500">{c.bookings} booking{c.bookings === 1 ? "" : "s"}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(c.bookings / d.topCustomers![0].bookings) * 100}%`, background: "#257de0" }} /></div>
                    </li>
                  ))}
                </ol>
              ) : <p className="py-8 text-center text-sm text-slate-500">No bookings this month yet.</p>}
            </Card>
          )}
        </div>
      )}

      {/* the Superadmin's view over all branches and users */}
      {(d.branches || d.activity) && (
        <div className="grid gap-5 xl:grid-cols-5">
          {d.branches && (
            <Card title="Branches at a glance" icon={Building2} className="xl:col-span-3">
              <table className="w-full table-fixed text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="w-[30%] py-2 pr-2 font-semibold">Branch</th>
                    <th className="py-2 pr-2 text-right font-semibold">Trips today</th>
                    <th className="py-2 pr-2 text-right font-semibold">To allot</th>
                    <th className="hidden py-2 pr-2 text-right font-semibold sm:table-cell">To close</th>
                    <th className="hidden py-2 pr-2 text-right font-semibold md:table-cell">To invoice</th>
                    <th className="hidden py-2 pr-2 text-right font-semibold lg:table-cell">Invoiced this month</th>
                    <th className="py-2 text-right font-semibold">To receive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.branches.map((b) => (
                    <tr key={b.id}>
                      <td className="truncate py-2 pr-2 font-medium text-slate-800" title={b.branch}>{b.branch}</td>
                      <td className="py-2 pr-2 text-right tabular-nums">{b.startToday}{b.onRoad ? <span className="block text-[11px] text-slate-500">{b.onRoad} on road</span> : null}</td>
                      <td className={cn("py-2 pr-2 text-right tabular-nums", b.toAllot > 0 && "font-bold text-red-600")}>{b.toAllot}</td>
                      <td className="hidden py-2 pr-2 text-right tabular-nums sm:table-cell">{b.toClose}</td>
                      <td className="hidden py-2 pr-2 text-right tabular-nums md:table-cell">{b.toBill}</td>
                      <td className="hidden py-2 pr-2 text-right tabular-nums lg:table-cell">{inr(b.monthInvoiced)}</td>
                      <td className="py-2 text-right tabular-nums">{inr(b.balance)}{b.overdueBalance ? <span className="block text-[11px] font-semibold text-red-600">{inr(b.overdueBalance)} overdue</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          {d.activity && (
            <Card title="Latest activity" icon={History} className={d.branches ? "xl:col-span-2" : "xl:col-span-5"} action={<MoreLink href="/admin/role/audit-trail">Audit trail</MoreLink>}>
              {d.activity.length ? (
                <ul className="space-y-3">
                  {d.activity.map((a) => (
                    <li key={a.id} className="flex gap-2.5">
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", a.level === "ERROR" ? "bg-red-500" : a.level === "WARN" ? "bg-amber-500" : "bg-slate-300")} aria-hidden />
                      <span className="min-w-0">
                        <span className="line-clamp-2 block text-sm text-slate-800" title={a.narration}>{a.narration}</span>
                        <span className="block text-[11px] text-slate-500">{a.at.slice(8, 10)}-{a.at.slice(5, 7)} {a.at.slice(11)}{a.level !== "INFO" ? ` · ${a.level === "ERROR" ? "Error" : "Warning"}` : ""}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-8 text-center text-sm text-slate-500">Nothing recorded yet.</p>}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
