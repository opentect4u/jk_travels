"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline } from "@/components/admin/ui/buttons";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useAgreement } from "@/lib/admin/divisionRates";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { formatDate } from "@/lib/utils/format";
import { AgreementForm, RATES_HREF } from "./AgreementForm";

/** /admin/master/division-rates/new */
export function AddAgreementPage() {
  return (
    <>
      <PageHeader title="Add agreement" description="Choose the division and the period the agreement runs. You add its rates next." />
      <AgreementForm />
    </>
  );
}

/** /admin/master/division-rates/[id]/edit  (the URL holds an encrypted token, not the id) */
export function EditAgreementPage() {
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("agreement", token);
  const { data: agreement, error, isPending } = useAgreement(decoded.id);
  useBreadcrumbLabel(`${RATES_HREF}/${token}`, agreement ? `${agreement.customerName} · ${agreement.divisionName}` : undefined);

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) {
    return <div className="space-y-5" aria-busy aria-label="Loading agreement"><div className="h-8 w-48 animate-pulse rounded bg-slate-200" /><div className="h-64 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" /></div>;
  }
  if (decoded.status === "invalid" || error || !agreement) {
    const missing = decoded.status === "invalid" || (error instanceof ApiError && error.status === 404);
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
        <span className="grid size-14 place-items-center rounded-full bg-slate-100 text-slate-400"><SearchX className="size-7" /></span>
        <h2 className="text-lg font-bold text-slate-900">{missing ? "Agreement not found" : "Could not open this agreement"}</h2>
        <p className="max-w-sm text-sm text-slate-500">{missing ? "It may not exist, or it is outside the branch you are working in." : (error?.message ?? "Please try again.")}</p>
        <Link href={RATES_HREF} className={btnOutline}>Back to agreements</Link>
      </div>
    );
  }
  return (
    <>
      <PageHeader title="Edit agreement" description={`${agreement.customerName} · ${agreement.divisionName} · ${formatDate(agreement.fromDate)} – ${formatDate(agreement.toDate)}`} />
      <AgreementForm agreement={agreement} />
    </>
  );
}
