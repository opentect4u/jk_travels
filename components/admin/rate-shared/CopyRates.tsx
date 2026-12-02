"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, CircleAlert, CopyPlus, Loader2, Phone, Search, TriangleAlert } from "lucide-react";
import { Can } from "@/components/admin/auth/Can";
import { Modal } from "@/components/admin/ui/Modal";
import { ApiError } from "@/lib/api/client";
import { useCopyRates, useCopySources, type CopyResult, type CopySource, type RateApi } from "@/lib/admin/contractFiles";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";

type Period = CopySource["period"];
type Contract = { id: number; fromDate: string; toDate: string };
/** The words of each screen. */
const WORDS: Record<RateApi, { noun: string; unit: string }> = { "division-rates": { noun: "customer", unit: "customer / division" }, "supplier-rates": { noun: "supplier", unit: "supplier" } };
const PERIOD_LABEL: Record<Period, string> = { current: "Running", upcoming: "Starts later", expired: "Ended" };
const PERIOD_TONE: Record<Period, string> = { current: "bg-emerald-100 text-emerald-700", upcoming: "bg-sky-100 text-sky-700", expired: "bg-slate-200 text-slate-600" };
const range = (a: string, b: string) => `${formatDate(a)} – ${formatDate(b)}`;

/** "Copy rates from another customer / supplier" button + dialog: pick one, confirm, copy. `onCopied` receives what was copied and where from. */
export function CopyRatesButton({ api, contract, onCopied }: { api: RateApi; contract: Contract; onCopied: (r: CopyResult) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Can page={api} op="edit">
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10"><CopyPlus className="size-3.5" /> Copy rates from another {WORDS[api].noun}</button>
      {open && <CopyDialog api={api} contract={contract} onClose={() => setOpen(false)} onCopied={(r) => { setOpen(false); onCopied(r); }} />}
    </Can>
  );
}

function CopyDialog({ api, contract, onClose, onCopied }: { api: RateApi; contract: Contract; onClose: () => void; onCopied: (r: CopyResult) => void }) {
  const w = WORDS[api];
  const sources = useCopySources(api, contract.id, true);
  const copy = useCopyRates(api, contract.id);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<CopySource | null>(null); // set = the confirmation question is showing
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (sources.data ?? []).filter((s) => !needle || `${s.title} ${s.subtitle} ${s.phone}`.toLowerCase().includes(needle));
  }, [sources.data, q]);

  async function confirm() {
    if (!picked || copy.isPending) return;
    setError(null);
    try { onCopied(await copy.mutateAsync(picked.id)); }
    catch (err) { setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not copy the rates. Please try again."); }
  }

  return (
    <Modal open onClose={copy.isPending ? () => undefined : onClose} title={`Copy rates from another ${w.noun}`} size="lg">
      {picked ? (
        <div className="space-y-4 p-5">
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 px-4 py-3 text-amber-900 ring-1 ring-amber-200">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div className="space-y-2 text-sm">
              <p className="text-base font-bold">Are you sure you want to continue?</p>
              <p>All rates of <strong>{picked.title}{picked.subtitle ? ` · ${picked.subtitle}` : ""}</strong> ({range(picked.fromDate, picked.toDate)}, {picked.rateSets} {picked.rateSets === 1 ? "rate set" : "rate sets"}) will be copied into this contract ({range(contract.fromDate, contract.toDate)}).</p>
              <p>Copied: vehicle groups, cities, duty charts, allowances, early start &amp; night. Contract dates and documents are not copied. Rates already saved here for the same vehicle group and city will be replaced.</p>
            </div>
          </div>
          {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-4 shrink-0" />{error}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={onClose} disabled={copy.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">No</button>
            <button type="button" onClick={() => void confirm()} disabled={copy.isPending} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-60">
              {copy.isPending && <Loader2 className="size-4 animate-spin" />}{copy.isPending ? "Copying…" : "Yes, copy"}
            </button>
          </div>
          {!copy.isPending && <button type="button" onClick={() => { setPicked(null); setError(null); }} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"><ArrowLeft className="size-3.5" /> Choose a different {w.noun}</button>}
        </div>
      ) : (
        <div className="p-5">
          <p className="mb-3 text-sm text-slate-600">Choose the {w.unit} to copy from. Only contracts that have saved rates are listed.</p>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={api === "supplier-rates" ? "Search supplier, owner or phone…" : "Search customer, division or phone…"} aria-label={`Search ${w.noun}s`} autoFocus className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
          </div>
          {sources.isError ? <p role="alert" className="py-8 text-center text-sm font-medium text-red-600">Could not load the list. Close this and try again.</p>
            : !sources.data ? <div className="space-y-2" aria-busy aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}</div>
            : shown.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">{sources.data.length === 0 ? `No other ${w.noun} has saved rates yet.` : `No ${w.noun} matches your search.`}</p>
            : (
              <ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
                {shown.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => setPicked(s)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left hover:border-brand/50 hover:bg-brand/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-900">{s.title}</span>
                        {s.subtitle && <span className="block truncate text-sm text-slate-600">{s.subtitle}</span>}
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500"><Phone className="size-3.5 text-slate-400" aria-hidden />{s.phone || "No phone number"}</span>
                      </span>
                      <span className="flex flex-col items-end gap-1 text-xs text-slate-600">
                        <span>{range(s.fromDate, s.toDate)}</span>
                        <span className="flex items-center gap-2"><span className={cn("rounded-full px-2 py-0.5 font-semibold", PERIOD_TONE[s.period])}>{PERIOD_LABEL[s.period]}</span><span>{s.rateSets} {s.rateSets === 1 ? "rate set" : "rate sets"}</span></span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </div>
      )}
    </Modal>
  );
}
