"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2, RotateCcw, Search, X } from "lucide-react";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { FormField, SearchableSelect } from "@/components/admin/form/controls";
import { DateRangePicker } from "@/components/admin/form/DateRangePicker";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { btnDanger, btnPrimary } from "@/components/admin/ui/buttons";
import { downloadReport, useReportMeta, type ReportColumn, type ReportMeta, type ReportRow } from "@/lib/admin/reports";
import { cn } from "@/lib/utils/cn";

const MAX_FRAME_DAYS = 3660;
const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dec = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const dmy = (s: string) => s.slice(0, 10).split("-").reverse().join("-");
const NUMERIC = new Set(["money", "int", "decimal"]);
const HIDE: Record<string, string> = { md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell" };

/** A value as the screen shows it. */
function show(c: ReportColumn, v: string | number | null | undefined) {
  if (v === null || v === undefined || v === "") return <span className="text-slate-300">—</span>;
  if (c.type === "money") return <span className="tabular-nums">{money(Number(v))}</span>;
  if (c.type === "decimal") return <span className="tabular-nums">{dec(Number(v))}</span>;
  if (c.type === "int") return <span className="tabular-nums">{Number(v)}</span>;
  if (c.type === "date") return <span className="whitespace-nowrap">{dmy(String(v))}</span>;
  return <span className="break-words">{String(v)}</span>;
}

/** Report > any report: the filters, the result (paged, sortable, searchable, totals of all pages) and the Excel / PDF download. */
export function ReportScreen({ reportKey }: { reportKey: string }) {
  const meta = useReportMeta(reportKey);
  if (meta.isPending) return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading" />;
  if (meta.isError || !meta.data) return <p role="alert" className="rounded-2xl bg-white p-8 text-center text-sm font-medium text-red-600 ring-1 ring-slate-200">{meta.error?.message ?? "Could not load the report."}</p>;
  return <Screen key={reportKey} meta={meta.data} />;
}

type Values = Record<string, string>;
const initialOf = (m: ReportMeta): Values => {
  const v: Values = {};
  for (const f of m.filters) {
    if (f.type === "dateRange") { v.from = f.defaultValue.from; v.to = f.defaultValue.to; }
    else if (f.type === "enum") v[f.key] = f.defaultValue;
    else v[f.key] = "";
  }
  return v;
};

function Screen({ meta }: { meta: ReportMeta }) {
  const [initial] = useState(() => initialOf(meta));
  const [draft, setDraft] = useState<Values>(initial);
  const [applied, setApplied] = useState<Values>(initial);
  useEffect(() => { const t = setTimeout(() => setApplied(draft), 350); return () => clearTimeout(t); }, [draft]); // follows the filters after a short pause
  const set = (p: Values) => setDraft((d) => ({ ...d, ...p }));
  // the table drops empty values, so "no date limit" travels as "-" (a missing date means "the default frame" to the server)
  const extra = useMemo(() => ({ ...applied, ...("from" in applied ? { from: applied.from || "-", to: applied.to || "-" } : {}) }), [applied]);

  const columns = useMemo((): Column<ReportRow>[] => meta.columns.map((c) => ({
    key: c.key, header: c.header, sortable: true, align: NUMERIC.has(c.type) ? "right" : "left", hideBelow: c.hide, cell: (r: ReportRow) => show(c, r[c.key]),
  })), [meta.columns]);

  const footer = useMemo(() => function Footer(data: { sums?: Record<string, number>; total?: number }) {
    if (!data.sums || !meta.columns.some((c) => c.total) || !data.total) return null;
    return (
      <tr className="text-sm font-bold text-slate-900">
        {meta.columns.map((c, i) => (
          <td key={c.key} className={cn("px-3 py-3", NUMERIC.has(c.type) && "text-right tabular-nums", c.hide && HIDE[c.hide])}>
            {c.total ? (c.type === "money" ? money(data.sums![c.key] ?? 0) : dec(data.sums![c.key] ?? 0)) : i === 0 ? "Total (all pages)" : ""}
          </td>
        ))}
      </tr>
    );
  }, [meta.columns]);

  return (
    <>
      <PageHeader title={meta.title} description={meta.description} actions={meta.canExport ? <DownloadMenu reportKey={meta.key} params={extra} /> : undefined} />
      <form onSubmit={(e) => { e.preventDefault(); setApplied(draft); }} className="mb-4 rounded-2xl bg-white ring-1 ring-slate-200" noValidate>
        <div className="grid gap-x-4 gap-y-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {meta.filters.map((f) => {
            if (f.type === "dateRange") return (
              <div key={f.key} className="sm:col-span-2">
                <FormField label={`${f.label} (from – to)`} hint={draft.from ? undefined : "Not limited to any dates."}>
                  {() => (
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1"><DateRangePicker from={draft.from} to={draft.to} today={meta.today} defaultRange={f.defaultValue.from ? f.defaultValue : { from: meta.today, to: meta.today }} maxDays={MAX_FRAME_DAYS} onChange={(from, to) => set({ from, to })} /></div>
                      {draft.from && <button type="button" onClick={() => set({ from: "", to: "" })} aria-label="Remove the date limit" title="Remove the date limit" className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X className="size-4" /></button>}
                    </div>
                  )}
                </FormField>
              </div>
            );
            const all = f.type === "id" ? `All ${f.label.toLowerCase()}s` : "All";
            const opts = f.type === "enum" && f.noAll ? f.options : [{ value: "", label: all }, ...f.options];
            return (
              <FormField key={f.key} label={f.label}>
                {(a) => <SearchableSelect {...a} name={f.key} value={draft[f.key] ?? ""} onChange={(v) => set({ [f.key]: v })} options={opts} placeholder={all} />}
              </FormField>
            );
          })}
          <div className="flex items-end justify-end gap-2 sm:col-span-2 xl:col-span-1 xl:col-start-4">
            <button type="button" onClick={() => { setDraft(initial); setApplied(initial); }} className={cn(btnDanger, "h-10")}><RotateCcw className="size-4" /> Reset</button>
            <button type="submit" className={cn(btnPrimary, "h-10")}><Search className="size-4" /> Search</button>
          </div>
        </div>
      </form>
      <ServerDataTable<ReportRow>
        queryKey={`report-${meta.key}`} endpoint={`/reports/${meta.key}`} columns={columns} rowKey={(r) => JSON.stringify(r)} defaultSort={meta.defaultSort} defaultDir={meta.defaultDir}
        searchPlaceholder="Search the result…" extra={extra} dense emptyTitle="Nothing to show" emptyHint="Nothing matches these filters. Try a wider date range." footer={footer as never}
      />
    </>
  );
}

/** Excel / PDF of every row that matches the filters and the search box (not only the page on screen). */
function DownloadMenu({ reportKey, params }: { reportKey: string; params: Values }) {
  const url = useSearchParams();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"xlsx" | "pdf" | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  async function run(format: "xlsx" | "pdf") {
    setBusy(format); setError(""); setOpen(false);
    const p: Values = { ...params };
    for (const k of ["q", "sort", "dir"]) { const v = url.get(k); if (v) p[k === "q" ? "search" : k] = v; }
    try { await downloadReport(reportKey, format, p); } catch (e) { setError(e instanceof Error ? e.message : "Could not prepare the download."); } finally { setBusy(null); }
  }
  const item = "flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50";
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} disabled={busy !== null} aria-haspopup="menu" aria-expanded={open} className={cn(btnPrimary.replace("bg-brand", "bg-emerald-600").replace("hover:bg-brand-dark", "hover:bg-emerald-700"), "h-10")}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}{busy ? "Preparing…" : "Download"}<ChevronDown className="size-4 opacity-80" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
          <p className="border-b border-slate-100 px-3.5 py-2 text-xs text-slate-500">Every row matching the filters and search, with totals.</p>
          <button type="button" role="menuitem" onClick={() => void run("xlsx")} className={item}><FileSpreadsheet className="size-4 text-emerald-600" aria-hidden />Excel (.xlsx)</button>
          <button type="button" role="menuitem" onClick={() => void run("pdf")} className={item}><FileText className="size-4 text-red-500" aria-hidden />PDF</button>
        </div>
      )}
      {error && <p role="alert" className="absolute right-0 z-40 mt-2 w-72 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 shadow ring-1 ring-red-200">{error}</p>}
    </div>
  );
}
