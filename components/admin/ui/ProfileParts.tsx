import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

/** Building blocks of the "view / print" profile of a record (employees, drivers...). Print-friendly: icons hide on paper, blocks never split across pages. */
export function Row({ icon, label, children }: { icon?: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2">
      {icon && <span className="mt-0.5 text-slate-400 print:hidden">{icon}</span>}
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</dt>
        <dd className="mt-0.5 break-words text-sm text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
      </div>
    </div>
  );
}

export function Block({ title, icon, children, className }: { title: string; icon: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("print-avoid-break rounded-xl border border-slate-200 bg-white p-4 print:border-slate-300", className)}>
      <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900"><span className="text-brand print:hidden">{icon}</span>{title}</h3>
      <dl className="divide-y divide-slate-100">{children}</dl>
    </section>
  );
}

