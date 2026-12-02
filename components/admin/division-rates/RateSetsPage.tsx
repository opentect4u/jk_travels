"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Suspense, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarRange, IndianRupee, Layers, MapPin, Pencil, Plus, Search, SearchX, Truck } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnOutline, btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useRateSets, useRateSet, useRateFormOptions, type Agreement, type RateSetRow } from "@/lib/admin/divisionRates";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatMoney } from "@/lib/utils/format";
import { encodeId } from "@/lib/utils/idToken";
import { useQuery } from "@tanstack/react-query";
import { RATES_HREF } from "./AgreementForm";
import { PERIOD_STYLE } from "./AgreementList";
import { RateSetForm } from "./RateSetForm";

function NotFound({ what, error, backHref }: { what: string; error?: Error | null; backHref: string }) {
  const missing = !error || (error instanceof ApiError && error.status === 404);
  return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
      <h2 className="text-lg font-bold text-slate-900">{missing ? `${what} not found` : `Could not open this ${what.toLowerCase()}`}</h2>
      <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
      <Link href={backHref} className={btnOutline}>Back</Link>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-5" aria-busy aria-label="Loading">
      <div className="h-8 w-56 animate-pulse rounded bg-slate-200" />
      <div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" />
    </div>
  );
}

/** The agreement a rate screen belongs to: customer · division and its period. */
function AgreementBar({ a }: { a: Agreement }) {
  const period = PERIOD_STYLE[a.period];
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200">
      <span className="inline-flex items-center gap-2 font-semibold text-slate-900"><Layers className="size-4 text-brand" aria-hidden />{a.customerName} · {a.divisionName}</span>
      <span className="inline-flex items-center gap-2 text-slate-600"><CalendarRange className="size-4 text-slate-400" aria-hidden />{formatDate(a.fromDate)} – {formatDate(a.toDate)}</span>
      <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", period.cls)}>{period.label}</span>
      {a.branchName && <span className="inline-flex items-center gap-2 text-slate-500"><MapPin className="size-4 text-slate-400" aria-hidden />{a.branchName}</span>}
    </div>
  );
}

/** Rows get their encrypted ids in the browser (one token per rate set). */
function useRowsWithRefs(sets: Omit<RateSetRow, "ref">[] | undefined) {
  const key = sets?.map((s) => s.id).join(",") ?? "";
  return useQuery({ queryKey: ["id-refs", "rate", key], queryFn: async () => Promise.all((sets ?? []).map(async (s) => ({ ...s, ref: await encodeId("rate", s.id) }))), enabled: sets !== undefined, staleTime: Infinity, gcTime: 60_000 });
}

/** /admin/master/division-rates/[id]/rates : every rate set (city + vehicle type) of one agreement. */
export function RateSetsPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("agreement", token);
  const { data, error, isPending } = useRateSets(decoded.id);
  const rows = useRowsWithRefs(data?.sets).data;
  const [q, setQ] = useState("");
  useBreadcrumbLabel(`${RATES_HREF}/${token}`, data ? `${data.agreement.customerName} · ${data.agreement.divisionName}` : undefined);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => !needle || `${r.city} ${r.state ?? ""} ${r.vehicleType} ${r.billingPattern ?? ""}`.toLowerCase().includes(needle));
  }, [rows, q]);

  if (decoded.status === "loading" || (decoded.status === "ready" && (isPending || !rows))) return <Skeleton />;
  if (decoded.status === "invalid" || error || !data) return <NotFound what="Agreement" error={decoded.status === "invalid" ? null : error} backHref={RATES_HREF} />;

  return (
    <>
      <PageHeader
        title="Agreement rates"
        description="Rates by city and vehicle type. Each one has its own duty chart and allowances."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={RATES_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Agreements</Link>
            <Can page="division-rates" op="add"><Link href={`${RATES_HREF}/${token}/rates/new`} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add rates</Link></Can>
          </div>
        }
      />
      <Suspense><SavedBanner messages={{ agreement: "Agreement added. Now add its rates.", created: "Rates added successfully.", updated: "Rates saved." }} /></Suspense>
      <AgreementBar a={data.agreement} />

      <div className="rounded-2xl bg-white ring-1 ring-slate-200">
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search city, vehicle type or billing pattern…" aria-label="Search rate sets" className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
          </div>
        </div>
        {rows!.length === 0 ? (
          <div className="grid place-items-center gap-2 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><IndianRupee className="size-7" /></span>
            <h2 className="font-bold text-slate-900">No rates yet</h2>
            <p className="max-w-sm text-sm text-slate-500">Add the rates for each city and vehicle type this agreement covers.</p>
            <Can page="division-rates" op="add"><Link href={`${RATES_HREF}/${token}/rates/new`} prefetch={false} className={cn(btnPrimary, "mt-2")}><Plus className="size-4" /> Add rates</Link></Can>
          </div>
        ) : shown.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500">No rate sets match your search.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-3">City</th><th className="px-4 py-3">Vehicle type</th><th className="hidden px-4 py-3 md:table-cell">Billing pattern</th><th className="hidden px-4 py-3 sm:table-cell">Duty types</th><th className="hidden px-4 py-3 lg:table-cell">Lowest basic rate</th><th className="px-4 py-3 text-right"><span className="sr-only">Action</span></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3"><p className="font-semibold text-slate-900">{r.city}</p>{r.state && <p className="text-xs text-slate-500">{r.state}</p>}</td>
                    <td className="px-4 py-3"><span className="inline-flex items-center gap-2 text-slate-800"><Truck className="size-4 shrink-0 text-slate-400" aria-hidden />{r.vehicleType}</span></td>
                    <td className="hidden px-4 py-3 md:table-cell text-slate-700">{r.billingPattern ?? "—"}</td>
                    <td className="hidden px-4 py-3 sm:table-cell font-bold tabular-nums text-slate-900">{r.duties}</td>
                    <td className="hidden px-4 py-3 lg:table-cell tabular-nums text-slate-700">{r.minRate === null ? "—" : formatMoney(r.minRate)}</td>
                    <td className="px-4 py-3 text-right"><Can page="division-rates" op="edit"><Link href={`${RATES_HREF}/${token}/rates/${r.ref}/edit`} prefetch={false} className={btnSmall} aria-label={`Edit rates of ${r.city} ${r.vehicleType}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">{rows!.length} rate {rows!.length === 1 ? "set" : "sets"}{shown.length !== rows!.length ? ` · ${shown.length} shown` : ""}</p>
      </div>
    </>
  );
}

/** /admin/master/division-rates/[id]/rates/new */
export function AddRateSetPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("agreement", token);
  const options = useRateFormOptions(decoded.id);
  useBreadcrumbLabel(`${RATES_HREF}/${token}`, options.data ? `${options.data.agreement.customerName} · ${options.data.agreement.divisionName}` : undefined);
  if (decoded.status === "loading" || (decoded.status === "ready" && options.isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || options.error || !options.data || decoded.id === null) return <NotFound what="Agreement" error={decoded.status === "invalid" ? null : options.error} backHref={RATES_HREF} />;
  return (
    <>
      <PageHeader title="Add rates" description="Rates for one city and vehicle type. Add a duty chart row for each package." />
      <AgreementBar a={options.data.agreement} />
      <RateSetForm agreementId={decoded.id} agreementToken={token} />
    </>
  );
}

/** /admin/master/division-rates/[id]/rates/[setId]/edit */
export function EditRateSetPage() {
  const { id: token, setId: setToken } = useParams<{ id: string; setId: string }>();
  const agreementId = useDecodedId("agreement", token);
  const setId = useDecodedId("rate", setToken);
  const { data, error, isPending } = useRateSet(agreementId.id, setId.id);
  useBreadcrumbLabel(`${RATES_HREF}/${token}`, data ? `${data.agreement.customerName} · ${data.agreement.divisionName}` : undefined);
  useBreadcrumbLabel(`${RATES_HREF}/${token}/rates/${setToken}`, data ? `${data.set.city} · ${data.set.vehicleType}` : undefined);

  if (agreementId.status === "loading" || setId.status === "loading" || (agreementId.status === "ready" && setId.status === "ready" && isPending)) return <Skeleton />;
  if (agreementId.status === "invalid" || setId.status === "invalid" || error || !data || agreementId.id === null) {
    return <NotFound what="Rate set" error={agreementId.status === "invalid" || setId.status === "invalid" ? null : error} backHref={`${RATES_HREF}/${token}/rates`} />;
  }
  return (
    <>
      <PageHeader title="Edit rates" description={`${data.set.city} · ${data.set.vehicleType}`} />
      <AgreementBar a={data.agreement} />
      <RateSetForm agreementId={agreementId.id} agreementToken={token} set={data.set} />
    </>
  );
}
