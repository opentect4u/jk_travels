"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { btnOutline } from "@/components/admin/ui/buttons";
import { cn } from "@/lib/utils/cn";

type Format = "xlsx" | "pdf";
const SORT_KEY: Record<string, string> = { location: "city" }; // the Location column sorts by city

/**
 * Download of what the list shows: the same tab, dates, filters, search and sort as the table, but every page of it (one row per booking, all the booking's data).
 * `extra` = the table's own filter parameters; the search and sort come from the address bar.
 */
export function DownloadMenu({ extra }: { extra: Record<string, string> }) {
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Format | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  async function download(format: Format) {
    setBusy(format); setError(""); setOpen(false);
    try {
      const qs = new URLSearchParams({ ...extra, format });
      const search = params.get("q"); if (search) qs.set("search", search);
      const sort = params.get("sort"); if (sort) qs.set("sort", SORT_KEY[sort] ?? sort);
      const dir = params.get("dir"); if (dir) qs.set("dir", dir);
      const res = await fetch(`/api/booking-list/export?${qs.toString()}`, { credentials: "same-origin" });
      if (!res.ok) {
        const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? "Could not prepare the download. Please try again.");
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `bookings.${format}`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare the download.");
    } finally { setBusy(null); }
  }

  const item = "flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50";
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} disabled={busy !== null} aria-haspopup="menu" aria-expanded={open} className={cn(btnOutline, "h-10")}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
        {busy ? "Preparing…" : "Download"}<ChevronDown className="size-4 text-slate-400" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
          <p className="border-b border-slate-100 px-3.5 py-2 text-xs text-slate-500">All bookings matching the dates, filters and search, one row each.</p>
          <button type="button" role="menuitem" onClick={() => void download("xlsx")} className={item}><FileSpreadsheet className="size-4 text-emerald-600" aria-hidden />Excel (.xlsx)</button>
          <button type="button" role="menuitem" onClick={() => void download("pdf")} className={item}><FileText className="size-4 text-red-500" aria-hidden />PDF</button>
        </div>
      )}
      {error && <p role="alert" className="absolute right-0 z-40 mt-2 w-72 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 shadow ring-1 ring-red-200">{error}</p>}
    </div>
  );
}
