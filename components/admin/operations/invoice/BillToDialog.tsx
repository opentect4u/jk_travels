"use client";

import { useMemo, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { FormField, SearchableSelect } from "@/components/admin/form/controls";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { type Address, type InvoiceOptions, useInvoiceDivision } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";

/** Who the invoice is billed to (editing): the company, its division and the address. The bookings keep their own customer. */
export interface BillTo { customerId: number; divisionId: number; customer: { name: string; division: string; phone: string }; addresses: Address[] }

export function BillToDialog({ options, current, onApply, onClose }: {
  options: InvoiceOptions; current: { customerId: number; divisionId: number; addressId: number }; onApply: (b: BillTo, addressId: number) => void; onClose: () => void;
}) {
  const [customerId, setCustomerId] = useState(String(current.customerId));
  const [divisionId, setDivisionId] = useState(String(current.divisionId));
  const [addressId, setAddressId] = useState(current.addressId);
  const customers = useMemo(() => {
    const seen = new Map<number, string>();
    for (const d of options.divisions) if (!seen.has(d.customerId)) seen.set(d.customerId, d.customerName);
    return [...seen].map(([id, label]) => ({ value: String(id), label }));
  }, [options.divisions]);
  const divisions = useMemo(() => options.divisions.filter((d) => String(d.customerId) === customerId).map((d) => ({ value: String(d.id), label: d.name })), [options.divisions, customerId]);
  const lists = useInvoiceDivision(divisionId ? Number(divisionId) : null);
  const addresses = lists.data?.addresses ?? [];
  const ready = Boolean(lists.data) && (addresses.length === 0 || addresses.some((a) => a.id === addressId));

  const pickCustomer = (v: string) => {
    const mine = options.divisions.filter((d) => String(d.customerId) === v);
    setCustomerId(v); setDivisionId(mine.length === 1 ? String(mine[0].id) : ""); setAddressId(0);
  };
  const apply = () => {
    if (!lists.data) return;
    onApply({ customerId: Number(customerId), divisionId: Number(divisionId), customer: lists.data.customer, addresses }, addressId);
  };
  return (
    <Modal open onClose={onClose} size="lg" title="Change bill to">
      <div className="space-y-4 p-5">
        <p className="rounded-xl bg-slate-50 p-3.5 text-sm text-slate-700 ring-1 ring-slate-200">Only the <b>bill to</b> of the invoice changes: the company, division, address, GST and PAN printed on it. The bookings keep their own customer, and everything else on the invoice stays the same.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Company" required>{(a) => <SearchableSelect {...a} name="billCustomerId" value={customerId} onChange={pickCustomer} options={customers} placeholder="Choose company" />}</FormField>
          <FormField label="Division" required>{(a) => <SearchableSelect {...a} name="billDivisionId" value={divisionId} onChange={(v) => { setDivisionId(v); setAddressId(0); }} options={divisions} disabled={!customerId} placeholder={customerId ? "Choose division" : "Choose a company first"} />}</FormField>
        </div>
        {divisionId && (
          <div>
            <p className="mb-2 text-sm font-semibold text-slate-800">Address</p>
            {lists.isPending ? <div className="h-20 animate-pulse rounded-xl bg-slate-100" aria-label="Loading" />
              : lists.isError ? <p role="alert" className="text-sm font-medium text-red-600">Could not load the addresses.</p>
              : addresses.length === 0 ? <p className="text-sm italic text-slate-500">This division has no saved address.</p>
              : (
                <ul className="space-y-2">
                  {addresses.map((a) => {
                    const on = a.id === addressId;
                    return (
                      <li key={a.id}>
                        <button type="button" onClick={() => setAddressId(a.id)} className={cn("flex w-full items-start gap-3 rounded-xl p-3.5 text-left ring-1 transition-colors", on ? "bg-brand/5 ring-brand" : "bg-white ring-slate-200 hover:bg-slate-50")}>
                          <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-1", on ? "bg-brand text-white ring-brand" : "ring-slate-300")}>{on && <Check className="size-3.5" />}</span>
                          <span className="min-w-0 text-sm"><span className="block whitespace-pre-line font-medium text-slate-900">{a.address || "—"}</span>
                            <span className="block text-xs text-slate-500">{[a.city, a.state].filter(Boolean).join(", ")}</span><span className="block text-xs text-slate-600">GSTIN: {a.gstin ?? "—"} · PAN: {a.pan ?? "—"}</span></span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
        <button type="button" className={btnOutline} onClick={onClose}>Close</button>
        <button type="button" disabled={!divisionId || !ready || lists.isFetching} onClick={apply} className={btnPrimary}>{lists.isFetching && <Loader2 className="size-4 animate-spin" aria-hidden />}Use this bill to</button>
      </div>
    </Modal>
  );
}
