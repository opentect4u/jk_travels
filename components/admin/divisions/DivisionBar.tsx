import { Layers, MapPin } from "lucide-react";
import type { DivisionSummary } from "@/lib/admin/divisionAddresses";
import { cn } from "@/lib/utils/cn";

/** The division (and its customer) a sub-screen belongs to. */
export function DivisionBar({ d }: { d: DivisionSummary }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200">
      <span className="inline-flex items-center gap-2 font-semibold text-slate-900"><Layers className="size-4 text-brand" aria-hidden />{d.name}</span>
      <span className="text-slate-600">{d.customerName}</span>
      <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", d.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{d.active ? "Active" : "Inactive"}</span>
      {d.branchName && <span className="inline-flex items-center gap-2 text-slate-500"><MapPin className="size-4 text-slate-400" aria-hidden />{d.branchName}</span>}
    </div>
  );
}
