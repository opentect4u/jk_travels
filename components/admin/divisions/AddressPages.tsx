"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileText, MapPin, Pencil, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnOutline, btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { NotFound, Skeleton } from "@/components/admin/suppliers/SupplierBits";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { openDivisionAddressFile, useDivisionAddress, useDivisionAddressFormOptions, useDivisionAddresses, type DivisionAddressRow, type DivisionAddressRowWithRef } from "@/lib/admin/divisionAddresses";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { encodeId } from "@/lib/utils/idToken";
import { DivisionBar } from "./DivisionBar";
import { DivisionAddressForm } from "./AddressForm";
import { DIVISIONS_HREF } from "./DivisionForm";

/** Rows get their encrypted ids in the browser (one token per address). */
function useRowsWithRefs(rows: DivisionAddressRow[] | undefined) {
  const key = rows?.map((r) => r.id).join(",") ?? "";
  return useQuery({ queryKey: ["id-refs", "division-address", key], queryFn: async (): Promise<DivisionAddressRowWithRef[]> => Promise.all((rows ?? []).map(async (r) => ({ ...r, ref: await encodeId("division-address", r.id) }))), enabled: rows !== undefined, staleTime: Infinity, gcTime: 60_000 });
}

/** /admin/master/divisions/[id]/addresses : every address of one division. */
export function DivisionAddressesPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("division", token);
  const { data, error, isPending } = useDivisionAddresses(decoded.id);
  const rows = useRowsWithRefs(data?.addresses).data;
  const [q, setQ] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, data?.division.name);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => !needle || `${r.city} ${r.state} ${r.billingAddress} ${r.gstNo} ${r.panNo}`.toLowerCase().includes(needle));
  }, [rows, q]);

  if (decoded.status === "loading" || (decoded.status === "ready" && (isPending || !rows))) return <Skeleton />;
  if (decoded.status === "invalid" || error || !data) return <NotFound what="Division" error={decoded.status === "invalid" ? null : error} backHref={DIVISIONS_HREF} />;
  const addHref = `${DIVISIONS_HREF}/${token}/addresses/new`;

  return (
    <>
      <PageHeader
        title="Division address details"
        description="Billing addresses with GST and PAN, one per city"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={DIVISIONS_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Divisions</Link>
            <Link href={addHref} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add address</Link>
          </div>
        }
      />
      <Suspense><SavedBanner messages={{ created: "Address added successfully.", updated: "Address saved." }} /></Suspense>
      <DivisionBar d={data.division} />
      {fileError && <div role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{fileError}</div>}

      <div className="rounded-2xl bg-white ring-1 ring-slate-200">
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search city, state, address, GST or PAN…" aria-label="Search addresses" className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
          </div>
        </div>
        {rows!.length === 0 ? (
          <div className="grid place-items-center gap-2 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><MapPin className="size-7" /></span>
            <h2 className="font-bold text-slate-900">No addresses yet</h2>
            <p className="max-w-sm text-sm text-slate-500">Add the billing address of this division for each city it is invoiced in.</p>
            <Link href={addHref} prefetch={false} className={cn(btnPrimary, "mt-2")}><Plus className="size-4" /> Add address</Link>
          </div>
        ) : shown.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500">No addresses match your search.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-3">City</th><th className="hidden px-4 py-3 md:table-cell">Billing address</th><th className="hidden px-4 py-3 sm:table-cell">GST</th><th className="hidden px-4 py-3 lg:table-cell">PAN</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right"><span className="sr-only">Action</span></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => (
                  <tr key={r.id} className="align-top hover:bg-slate-50/60">
                    <td className="px-4 py-3"><p className="font-semibold text-slate-900">{r.city}</p><p className="text-xs text-slate-500">{r.state}</p></td>
                    <td className="hidden max-w-xs px-4 py-3 text-slate-700 md:table-cell"><p className="line-clamp-2">{r.billingAddress}</p></td>
                    <td className="hidden px-4 py-3 sm:table-cell">
                      {r.gstApplicable ? (
                        <div className="space-y-1">
                          <p className="font-mono text-xs font-semibold tracking-wide text-slate-800">{r.gstNo || "—"}</p>
                          {r.hasGstAttach && <button type="button" onClick={() => { setFileError(null); openDivisionAddressFile(decoded.id!, r.id).catch((e: Error) => setFileError(e.message)); }} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><FileText className="size-3.5" aria-hidden />Certificate</button>}
                        </div>
                      ) : <span className="text-xs italic text-slate-400">Not applicable</span>}
                    </td>
                    <td className="hidden px-4 py-3 font-mono text-xs tracking-wide text-slate-700 lg:table-cell">{r.panNo || <span className="font-sans italic text-slate-400">Not provided</span>}</td>
                    <td className="px-4 py-3"><span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span></td>
                    <td className="px-4 py-3 text-right"><Link href={`${DIVISIONS_HREF}/${token}/addresses/${r.ref}/edit`} prefetch={false} className={btnSmall} aria-label={`Edit address in ${r.city}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">{rows!.length} {rows!.length === 1 ? "address" : "addresses"}{shown.length !== rows!.length ? ` · ${shown.length} shown` : ""}</p>
      </div>
    </>
  );
}

/** /admin/master/divisions/[id]/addresses/new */
export function AddDivisionAddressPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("division", token);
  const options = useDivisionAddressFormOptions(decoded.id);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, options.data?.division.name);
  if (decoded.status === "loading" || (decoded.status === "ready" && options.isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || options.error || !options.data || decoded.id === null) return <NotFound what="Division" error={decoded.status === "invalid" ? null : options.error} backHref={DIVISIONS_HREF} />;
  return (
    <>
      <PageHeader title="Add division address" description="A billing address of this division for one city." />
      <DivisionBar d={options.data.division} />
      <DivisionAddressForm divisionId={decoded.id} divisionToken={token} />
    </>
  );
}

/** /admin/master/divisions/[id]/addresses/[addressId]/edit */
export function EditDivisionAddressPage() {
  const { id: token, addressId: addressToken } = useParams<{ id: string; addressId: string }>();
  const division = useDecodedId("division", token);
  const address = useDecodedId("division-address", addressToken);
  const { data, error, isPending } = useDivisionAddress(division.id, address.id);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, data?.division.name);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}/addresses/${addressToken}`, data ? data.address.city : undefined);
  const back = `${DIVISIONS_HREF}/${token}/addresses`;
  if (division.status === "loading" || address.status === "loading" || (division.status === "ready" && address.status === "ready" && isPending)) return <Skeleton />;
  if (division.status === "invalid" || address.status === "invalid" || error || !data || division.id === null) return <NotFound what="Address" error={division.status === "invalid" || address.status === "invalid" ? null : error} backHref={back} />;
  return (
    <>
      <PageHeader title="Edit division address" description={`${data.address.city}, ${data.address.state}`} />
      <DivisionBar d={data.division} />
      <DivisionAddressForm divisionId={division.id} divisionToken={token} address={data.address} />
    </>
  );
}
