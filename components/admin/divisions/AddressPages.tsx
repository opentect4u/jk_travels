"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Suspense, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, FileText, MapPin, Pencil, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnOutline, btnPrimary, btnSmall } from "@/components/admin/ui/buttons";
import { NotFound, Skeleton } from "@/components/admin/suppliers/SupplierBits";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { openDivisionAddressFile, useDivisionAddress, useDivisionAddressFormOptions, type DivisionAddressRowWithRef } from "@/lib/admin/divisionAddresses";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { useDivision } from "@/lib/admin/divisions";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { DivisionBar } from "./DivisionBar";
import { DivisionAddressForm } from "./AddressForm";
import { DIVISIONS_HREF } from "./DivisionForm";

const addRefs = withRefs("division-address");
const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

/** /admin/master/divisions/[id]/addresses : every address of one division. */
export function DivisionAddressesPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("division", token);
  const { data: division, error, isPending } = useDivision(decoded.id);
  const [fileError, setFileError] = useState<string | null>(null);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, division?.name);

  const columns = useMemo<Column<DivisionAddressRowWithRef>[]>(() => [
    {
      key: "city", header: "City", sortable: true, width: "sm:w-[20%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><MapPin className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{r.city}</p>
            <p className="truncate text-xs text-slate-500">{r.state}</p>
          </div>
        </div>
      ),
    },
    { key: "billingAddress", header: "Billing address", hideBelow: "md", width: "w-[30%]", cell: (r) => <p className="line-clamp-2 text-slate-700">{r.billingAddress}</p> },
    {
      key: "gst", header: "GST", sortable: true, hideBelow: "sm", width: "w-[18%]",
      cell: (r) => r.gstApplicable ? (
        <div className="space-y-1">
          <p className="font-mono text-xs font-semibold tracking-wide text-slate-800">{r.gstNo || "—"}</p>
          {r.hasGstAttach && <button type="button" onClick={() => { setFileError(null); openDivisionAddressFile(decoded.id!, r.id).catch((e: Error) => setFileError(e.message)); }} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><FileText className="size-3.5" aria-hidden />Certificate</button>}
        </div>
      ) : <span className="text-xs italic text-slate-400">Not applicable</span>,
    },
    {
      key: "pan", header: "PAN", sortable: true, hideBelow: "lg", width: "w-[14%]",
      cell: (r) => r.panNo || r.hasPanAttach ? (
        <div className="space-y-1">
          {r.panNo ? <p className="font-mono text-xs tracking-wide text-slate-700">{r.panNo}</p> : <NotProvided />}
          {r.hasPanAttach && <button type="button" onClick={() => { setFileError(null); openDivisionAddressFile(decoded.id!, r.id, "pan").catch((e: Error) => setFileError(e.message)); }} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"><FileText className="size-3.5" aria-hidden />PAN card</button>}
        </div>
      ) : <NotProvided />,
    },
    { key: "status", header: "Status", sortable: true, width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-20 sm:w-28",
      cell: (r) => <div className="flex justify-end"><Can page="divisions" op="edit"><Link href={`${DIVISIONS_HREF}/${token}/addresses/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit address in ${r.city}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can></div>,
    },
  ], [token, decoded.id]);

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || error || !division || decoded.id === null) return <NotFound what="Division" error={decoded.status === "invalid" ? null : error} backHref={DIVISIONS_HREF} />;
  const addHref = `${DIVISIONS_HREF}/${token}/addresses/new`;

  return (
    <>
      <PageHeader
        title="Division address details"
        description="Billing addresses with GST and PAN, one per city"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={DIVISIONS_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Divisions</Link>
            <Can page="divisions" op="add"><Link href={addHref} prefetch={false} className={btnPrimary}><Plus className="size-4" /> Add address</Link></Can>
          </div>
        }
      />
      <Suspense><SavedBanner messages={{ created: "Address added successfully.", updated: "Address saved." }} /></Suspense>
      <DivisionBar d={{ id: division.id, name: division.name, customerName: division.customerName, active: division.active, branchName: division.branchName }} />
      {fileError && <div role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{fileError}</div>}
      <ServerDataTable<DivisionAddressRowWithRef>
        queryKey={`division-addresses-${decoded.id}`}
        endpoint={`/divisions/${decoded.id}/addresses`}
        transformRows={addRefs}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="city"
        searchPlaceholder="Search city, state, address, GST or PAN…"
        emptyTitle="No addresses yet"
        emptyHint="Add the billing address of this division for each city it is invoiced in."
      />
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
