"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { useRouter, useSearchParams } from "next/navigation";
import { useCustomer } from "@/lib/admin/customers";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { btnOutline } from "@/components/admin/ui/buttons";
import { ArrowLeft, FileSpreadsheet, IndianRupee, Layers, Mail, MapPin, MessageCircle, Pencil, Phone, Plus, Receipt, Smartphone, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { ActionMenu, type ActionItem } from "@/components/admin/ui/ActionMenu";
import type { DivisionRow } from "@/lib/admin/divisions";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { DIVISIONS_HREF } from "./DivisionForm";

const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const addRefs = withRefs("division"); // each row gets `ref`, the encrypted id used in its Edit link
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

/** Contact person / Booking person / Guest with a lit SMS, Email and WhatsApp icon for each channel that is switched on. */
function Notifications({ r }: { r: DivisionRow }) {
  const rows = [["Contact", r.guestSms, r.guestEmail, r.guestWhatsapp], ["Booking", r.bookingSms, r.bookingEmail, r.bookingWhatsapp], ["Guest", r.otherSms, r.otherEmail, r.otherWhatsapp]] as const;
  return (
    <div className="space-y-0.5">
      {rows.map(([label, sms, email, whatsapp]) => (
        <p key={label} className="flex items-center gap-2 text-xs text-slate-600">
          <span className="w-14 shrink-0">{label}</span>
          <Smartphone className={cn("size-3.5", sms ? "text-emerald-600" : "text-slate-300")} aria-label={sms ? "SMS on" : "SMS off"} />
          <Mail className={cn("size-3.5", email ? "text-emerald-600" : "text-slate-300")} aria-label={email ? "Email on" : "Email off"} />
          <MessageCircle className={cn("size-3.5", whatsapp ? "text-emerald-600" : "text-slate-300")} aria-label={whatsapp ? "WhatsApp on" : "WhatsApp off"} />
        </p>
      ))}
    </div>
  );
}

/** The sub-screens of a division (address list, guests, billing guests, rate view). */
const manageItems = (r: DivisionRow): ActionItem[] => [
  { label: "Address details", href: `${DIVISIONS_HREF}/${r.ref}/addresses`, icon: <MapPin className="size-4" />, count: r.addresses, perm: { page: "divisions" } },
  { label: "Guest details", href: `${DIVISIONS_HREF}/${r.ref}/guests`, icon: <UsersRound className="size-4" />, count: r.guests, perm: { page: "divisions" } },
  { label: "Billing guest details", href: `${DIVISIONS_HREF}/${r.ref}/billing-guests`, icon: <Receipt className="size-4" />, count: r.billingGuests, perm: { page: "divisions" } },
  { label: "Car rate details (agreement wise)", href: `${DIVISIONS_HREF}/${r.ref}/rate-view`, icon: <FileSpreadsheet className="size-4" />, count: r.agreements, perm: { page: "divisions" } },
];

const columns: Column<DivisionRow>[] = [
  {
    key: "name", header: "Division", sortable: true, width: "sm:w-[24%]",
    cell: (r) => (
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><Layers className="size-5" /></span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{r.name}</p>
          <p className={cn("text-xs sm:hidden", r.active ? "text-emerald-600" : "text-slate-500")}>{r.active ? "Active" : "Inactive"}</p>
        </div>
      </div>
    ),
  },
  {
    key: "contact", header: "Contact person", sortable: true, hideBelow: "md", width: "w-[19%]",
    cell: (r) =>
      r.contactPerson || r.mobile || r.email ? (
        <div className="space-y-1">
          {r.contactPerson && <p className="truncate font-medium text-slate-800">{r.contactPerson}</p>}
          {r.mobile && <p className="flex items-center gap-2 text-xs text-slate-500"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.mobile}</span></p>}
          {r.email && <p className="flex items-center gap-2 text-xs text-slate-500"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.email}</span></p>}
        </div>
      ) : <NotProvided />,
  },
  { key: "addresses", header: "Addresses", sortable: true, hideBelow: "xl", width: "w-28", cell: (r) => <span className={cn("font-bold tabular-nums", r.addresses === 0 ? "text-slate-300" : "text-slate-900")}>{r.addresses.toLocaleString("en-IN")}</span> },
  { key: "notify", header: "Notify", hideBelow: "xl", width: "w-40", cell: (r) => <Notifications r={r} /> },
  { key: "branchName", header: "Branch", sortable: true, sortKey: "branch", hideBelow: "xl", width: "w-[12%]", cell: (r) => <span className="inline-flex items-center gap-1.5 text-slate-700"><MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.branchName ?? "—"}</span></span> },
  { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
  {
    key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-40 sm:w-64",
    cell: (r) => (
      <div className="flex justify-end gap-2">
        <Can page="divisions" op="edit"><Link href={`${DIVISIONS_HREF}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can>
        <Can page="division-rates"><Link href={`/admin/master/division-rates?division=${r.ref}`} prefetch={false} className={btnSmall} title={`Rates of ${r.name}`} aria-label={`Rates of ${r.name}`}><IndianRupee className="size-3.5" /> <span className="hidden sm:inline">Rate</span></Link></Can>
        <ActionMenu items={manageItems(r)} ariaLabel={`Addresses, guests and rates of ${r.name}`} />
      </div>
    ),
  },
];

const LAST_CUSTOMER_KEY = "divisions:customer";
const lastCustomer = () => { try { return sessionStorage.getItem(LAST_CUSTOMER_KEY); } catch { return null; } };

/** The list is always for ONE customer: /admin/master/divisions?customer=<encrypted customer id> (opened from Customer Details). */
export function DivisionList() {
  const router = useRouter();
  const search = useSearchParams();
  const fromUrl = search.get("customer");
  const saved = search.get("saved");
  // Back / save links point at the plain list: send them to the customer opened last (or to the customers list).
  const token = fromUrl;
  useEffect(() => {
    if (fromUrl) { try { sessionStorage.setItem(LAST_CUSTOMER_KEY, fromUrl); } catch { /* private mode: only the fallback is lost */ } return; }
    const t = lastCustomer();
    router.replace(t ? `${DIVISIONS_HREF}?customer=${t}${saved ? `&saved=${encodeURIComponent(saved)}` : ""}` : "/admin/master/customers"); // keep the "saved" banner
  }, [fromUrl, saved, router]);

  const decoded = useDecodedId("customer", token ?? "");
  const customer = useCustomer(decoded.id);
  const extra = useMemo(() => ({ customerId: decoded.id ? String(decoded.id) : "" }), [decoded.id]);

  if (!token || decoded.status === "loading") return null;
  if (decoded.status === "invalid") {
    return (
      <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">Customer not found</p>
        <p className="mt-1 text-sm text-slate-500">Open Customer Details and choose a customer to see their divisions.</p>
        <Link href="/admin/master/customers" className={cn(btnOutline, "mt-4")}>Go to customers</Link>
      </div>
    );
  }
  const customerName = customer.data?.name;
  return (
    <>
      <PageHeader
        title={customerName ? `Divisions of ${customerName}` : "Divisions"}
        description="The units of this customer, their contact person and who is notified"
        actions={<div className="flex flex-wrap gap-2"><Link href="/admin/master/customers" className={btnOutline}><ArrowLeft className="size-4" /> Customers</Link><Can page="divisions" op="add"><Link href={`${DIVISIONS_HREF}/new?customer=${token}`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add division</Link></Can></div>}
      />
      <SavedBanner messages={{ created: "Division added successfully.", updated: "Division details saved." }} />
      <ServerDataTable<DivisionRow>
        queryKey="divisions"
        endpoint="/divisions"
        extra={extra}
        enabled={decoded.id !== null}
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="name"
        searchPlaceholder="Search by division, contact person, branch…"
        emptyTitle="No divisions yet"
        emptyHint="Divisions you add will appear here."
      />
    </>
  );
}
