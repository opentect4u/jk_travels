"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { usePaymentOptions } from "@/lib/admin/purchasePayments";
import { PaymentForm } from "./PaymentForm";

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

/** /admin/operations/purchase-payment/new : record money paid to a supplier. */
export function AddPurchasePayment() {
  const { data: options, error, isPending, refetch } = usePaymentOptions();
  const [saved, setSaved] = useState<{ id: number; paymentNo: string } | null>(null);
  const [formKey, setFormKey] = useState(0);
  if (isPending) return <div className="h-96 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading" />;
  if (error || !options) return (
    <div className="mx-auto grid max-w-lg place-items-center gap-3 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <AlertTriangle className="size-8 text-amber-500" /><p className="text-sm text-slate-600">{errorText(error)}</p><button type="button" onClick={() => void refetch()} className={btnPrimary}>Try again</button>
    </div>
  );
  if (saved) return (
    <div className="mx-auto grid max-w-xl place-items-center gap-4 rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
      <span className="grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-9" /></span>
      <div>
        <h2 className="text-xl font-bold text-slate-900">Payment {saved.paymentNo} saved</h2>
        <p className="mt-1 text-sm text-slate-500">It is listed under Unsettled Payments until it is matched with purchase invoices.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => { setSaved(null); setFormKey((k) => k + 1); }} className={btnPrimary}><Plus className="size-4" /> Add another payment</button>
        <Link href="/admin/operations/purchase-payment/unsettled" className={btnOutline}><FileText className="size-4" /> View unsettled payments</Link>
      </div>
    </div>
  );
  return (
    <>
      <PageHeader title="Add purchase payment" description="Record money paid to a supplier. Fields marked * are required." actions={<Link href="/admin/operations/purchase-payment/unsettled" className={btnOutline}>All payments</Link>} />
      <PaymentForm key={formKey} page options={options} onSaved={setSaved} onCancel={() => history.back()} />
    </>
  );
}
