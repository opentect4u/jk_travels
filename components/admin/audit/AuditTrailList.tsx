"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnSmall } from "@/components/admin/ui/buttons";
import { Can } from "@/components/admin/auth/Can";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useDeleteAuditRecord, type AuditAction, type AuditRow } from "@/lib/admin/audit";
import { cn } from "@/lib/utils/cn";

const ACTIONS: AuditAction[] = ["LOGIN", "LOGOUT", "LOGIN_FAILED", "CLICK", "VIEW", "EDIT", "CREATE", "UPDATE", "DELETE", "ERROR", "SYSTEM"];
const TONE: Record<AuditAction, string> = {
  LOGIN: "bg-emerald-100 text-emerald-700", LOGOUT: "bg-slate-200 text-slate-700", LOGIN_FAILED: "bg-amber-100 text-amber-800", CLICK: "bg-sky-100 text-sky-700", VIEW: "bg-slate-100 text-slate-700",
  EDIT: "bg-violet-100 text-violet-700", CREATE: "bg-brand/10 text-brand", UPDATE: "bg-indigo-100 text-indigo-700", DELETE: "bg-red-100 text-red-700", ERROR: "bg-red-100 text-red-700", SYSTEM: "bg-slate-200 text-slate-700",
};
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const select = "h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20";

/** Asks WHY before a record is soft deleted; the record stays in the table, flagged with who / when / why. */
function DeleteDialog({ row, onClose }: { row: AuditRow | null; onClose: () => void }) {
  const remove = useDeleteAuditRecord();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!row || remove.isPending) return;
    setError(null);
    try {
      await remove.mutateAsync({ id: row.id, reason });
      setReason("");
      onClose();
    } catch (err) {
      setError(err instanceof ApiError && err.fields.reason ? err.fields.reason : err instanceof Error ? err.message : "Could not delete. Please try again.");
    }
  }
  const close = () => { setReason(""); setError(null); onClose(); };

  return (
    <Modal open={Boolean(row)} onClose={close} size="md" title="Delete audit record">
      <form onSubmit={submit} className="space-y-4 p-6">
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">{row?.narration}</p>
        <p className="text-sm text-slate-600">The record is not erased: it is marked as deleted with your name, the time and the reason below, and hidden from this list.</p>
        <label className="block text-sm font-semibold text-slate-800">
          Reason for deleting <span className="text-red-500" aria-hidden>*</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} autoFocus className={cn(inputClass(error ?? undefined), "mt-1.5 resize-y font-normal")} />
        </label>
        {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={close} disabled={remove.isPending} className={cn(btnOutline, "h-10")}>Cancel</button>
          <button type="submit" disabled={remove.isPending} className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
            {remove.isPending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Delete
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** /admin/role/audit-trail : everything every user does and every server error, newest first. Superadmin only. */
export function AuditTrailList() {
  const [actionType, setActionType] = useState("");
  const [level, setLevel] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);
  const [deleting, setDeleting] = useState<AuditRow | null>(null);
  const extra = useMemo(() => ({ actionType, level, from, to, includeDeleted: showDeleted ? "1" : "" }), [actionType, level, from, to, showDeleted]);

  const columns: Column<AuditRow>[] = [
    { key: "time", header: "Date & time", sortable: true, width: "w-44", cell: (r) => <span className={cn("whitespace-nowrap text-xs tabular-nums text-slate-700", r.deleted && "line-through opacity-60")}>{when(r.createdAt)}</span> },
    {
      key: "user", header: "User", sortable: true, hideBelow: "md", width: "w-[16%]",
      cell: (r) => <div className="min-w-0"><p className="truncate font-semibold text-slate-900">{r.userName ?? "—"}</p>{r.roleName && <p className="truncate text-xs text-slate-500">{r.roleName}</p>}</div>,
    },
    { key: "action", header: "Action", sortable: true, width: "w-36", cell: (r) => <span className={cn(pill, TONE[r.actionType])}>{r.actionType.replace("_", " ")}</span> },
    {
      key: "narration", header: "What happened", width: "sm:w-[40%]",
      cell: (r) => (
        <div className="min-w-0">
          <p className={cn("break-words text-slate-800", r.deleted && "line-through opacity-60")}>{r.narration}</p>
          {r.statusCode && <p className="mt-0.5 text-xs text-slate-500">{r.httpMethod} {r.apiPath} · {r.statusCode}{r.errorCode ? ` · ${r.errorCode}` : ""}</p>}
          {r.deleted && <p className="mt-0.5 text-xs font-medium text-red-600">Deleted by {r.deletedBy}{r.deletedAt ? ` on ${when(r.deletedAt)}` : ""}</p>}
        </div>
      ),
    },
    { key: "ip", header: "IP address", sortable: true, hideBelow: "lg", width: "w-36", cell: (r) => <span className="font-mono text-xs text-slate-600">{r.ip ?? "—"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-24",
      cell: (r) => r.deleted ? <span className="text-xs italic text-slate-400">Deleted</span> : (
        <Can page="audit" op="delete">
          <button type="button" onClick={() => setDeleting(r)} className={cn(btnSmall, "text-red-600 ring-red-200 hover:bg-red-50")} data-audit="off" aria-label={`Delete audit record ${r.id}`}><Trash2 className="size-3.5" /> <span className="hidden sm:inline">Delete</span></button>
        </Can>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Audit Trail" description="What every user does in the application, and every error the server returns. Records are never erased, only marked as deleted." />
      <ServerDataTable<AuditRow>
        queryKey="audit-trail"
        endpoint="/audit"
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="time"
        defaultDir="desc"
        extra={extra}
        searchPlaceholder="Search user, what happened, IP address, error…"
        emptyTitle="Nothing recorded yet"
        emptyHint="User activity and errors will appear here."
        toolbar={
          <>
            <select value={actionType} onChange={(e) => setActionType(e.target.value)} aria-label="Action" className={select}>
              <option value="">All actions</option>
              {ACTIONS.map((a) => <option key={a} value={a}>{a.replace("_", " ")}</option>)}
            </select>
            <select value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Level" className={select}>
              <option value="">All levels</option>
              <option value="INFO">Info</option><option value="WARN">Warning</option><option value="ERROR">Error</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-600">From <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={select} /></label>
            <label className="flex items-center gap-2 text-sm text-slate-600">To <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={select} /></label>
            <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} className="size-4 rounded border-slate-300" /> Show deleted</label>
          </>
        }
      />
      <DeleteDialog row={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
