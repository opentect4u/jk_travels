"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { inputClass } from "@/components/admin/form/controls";
import type { PersonSuggestion } from "@/lib/admin/bookings";
import { cn } from "@/lib/utils/cn";

/** The text with the part the user typed shown in bold / highlighted (case-insensitive, first match). */
export function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark className="rounded bg-brand/15 px-0.5 font-semibold text-brand">{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}

/**
 * A text box that suggests saved people while it has focus: every saved name when empty, the matching ones (match highlighted) while typing.
 * Choosing a suggestion (click, or Enter on the highlighted one) calls `onPick`; typing anything calls `onText`, which makes it a NEW entry in the parent.
 * `load(query)` fetches the suggestions (the box debounces typing and ignores answers that arrive late).
 */
export function NameSuggest({ id, name, value, onText, onPick, load, placeholder, disabled, error, maxLength, ...aria }: {
  id?: string; name: string; value: string; onText: (text: string) => void; onPick: (row: PersonSuggestion) => void; load: (query: string) => Promise<PersonSuggestion[]>;
  placeholder?: string; disabled?: boolean; error?: string; maxLength?: number; "aria-invalid"?: boolean; "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<PersonSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;
  const ticket = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const box = useRef<HTMLDivElement>(null);

  function fetchRows(query: string, delay: number, highlightFirst: boolean) {
    clearTimeout(timer.current);
    const mine = ++ticket.current;
    setBusy(true);
    timer.current = setTimeout(async () => {
      try {
        const found = await load(query);
        if (mine !== ticket.current) return; // a newer request is on its way
        setRows(found); setFailed(false); setActive(highlightFirst && found.length ? 0 : -1);
      } catch {
        if (mine === ticket.current) { setRows([]); setFailed(true); setActive(-1); }
      } finally {
        if (mine === ticket.current) setBusy(false);
      }
    }, delay);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  const pick = (row: PersonSuggestion) => { ticket.current++; clearTimeout(timer.current); setBusy(false); setOpen(false); setActive(-1); onPick(row); };

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); fetchRows(value, 0, false); return; }
      if (rows.length) setActive((a) => (e.key === "ArrowDown" ? (a + 1) % rows.length : (a <= 0 ? rows.length - 1 : a - 1)));
    } else if (e.key === "Enter" && open && active >= 0 && rows[active]) {
      e.preventDefault(); // choosing a suggestion must not submit the form
      pick(rows[active]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation(); setOpen(false);
    } else if (e.key === "Tab") setOpen(false);
  }

  return (
    <div ref={box} className="relative" onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <input
        id={id} name={name} type="text" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? listId : undefined} aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        value={value} disabled={disabled} maxLength={maxLength} placeholder={placeholder} autoComplete="off" className={cn(inputClass(error), "pr-9")} {...aria}
        onFocus={() => { if (disabled) return; setOpen(true); fetchRows(value, 0, false); }}
        onChange={(e) => { onText(e.target.value); setOpen(true); fetchRows(e.target.value, 180, true); }}
        onKeyDown={onKeyDown}
      />
      {busy && <Loader2 className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-slate-400" aria-hidden />}
      {open && !disabled && (
        <ul id={listId} role="listbox" className="menu-in absolute left-0 right-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/10">
          {rows.length === 0 ? (
            <li className="px-3 py-3 text-sm text-slate-500" role="presentation">
              {failed ? "Could not load suggestions." : busy ? "Searching…" : value.trim() ? "No saved match. It will be added as a new entry." : "Nothing saved yet. Type a name to add a new entry."}
            </li>
          ) : rows.map((r, i) => (
            <li key={r.id} id={optionId(i)} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)} onMouseEnter={() => setActive(i)}
                className={cn("flex w-full items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm", i === active ? "bg-brand/10" : "hover:bg-slate-50")}>
                <span className="min-w-0 truncate text-slate-900"><Highlight text={r.name} query={value} /></span>
                {r.phone && <span className="shrink-0 text-xs tabular-nums text-slate-500">{r.phone}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
