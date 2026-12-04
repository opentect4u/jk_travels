"use client";

import { useId, useRef, useState } from "react";
import { inputClass } from "@/components/admin/form/controls";
import { Highlight } from "./NameSuggest";
import { cn } from "@/lib/utils/cn";

/**
 * An address box that offers the guests' previous addresses while it has focus (all of them when empty or when the text is one of them, the matching ones while typing).
 * Picking one fills the box; the user can always just type. Without suggestions it is a plain text area.
 */
export function AddressSuggest({ id, name, value, onChange, suggestions, readOnly, error, maxLength, rows = 2, ...aria }: {
  id?: string; name: string; value: string; onChange: (text: string) => void; suggestions: string[]; readOnly?: boolean; error?: string; maxLength?: number; rows?: number;
  "aria-invalid"?: boolean; "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const q = value.trim().toLowerCase();
  const shown = !q || suggestions.some((s) => s.toLowerCase() === q) ? suggestions : suggestions.filter((s) => s.toLowerCase().includes(q));
  const visible = open && !readOnly && shown.length > 0;
  const pick = (s: string) => { onChange(maxLength ? s.slice(0, maxLength) : s); setOpen(false); setActive(-1); };

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!visible) { if (e.key === "ArrowDown" && !readOnly && shown.length) { e.preventDefault(); setOpen(true); } return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (e.key === "ArrowDown" ? (a + 1) % shown.length : a <= 0 ? shown.length - 1 : a - 1)); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(shown[active]); }
    else if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
  }

  return (
    <div ref={box} className="relative" onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <textarea id={id} name={name} rows={rows} value={value} readOnly={readOnly} maxLength={maxLength} autoComplete="off" {...aria}
        role={suggestions.length ? "combobox" : undefined} aria-autocomplete={suggestions.length ? "list" : undefined} aria-expanded={suggestions.length ? visible : undefined} aria-controls={visible ? listId : undefined}
        onFocus={() => setOpen(true)} onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }} onKeyDown={onKeyDown}
        className={cn(inputClass(error), "resize-none", readOnly && "bg-slate-50 text-slate-600")} />
      {visible && (
        <ul id={listId} role="listbox" aria-label="Previous addresses" className="menu-in absolute left-0 right-0 z-30 mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/10">
          <li role="presentation" className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Previous addresses of the guests</li>
          {shown.map((s, i) => (
            <li key={s} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} onMouseEnter={() => setActive(i)}
                className={cn("block w-full rounded-lg px-3 py-2 text-left text-sm text-slate-900", i === active ? "bg-brand/10" : "hover:bg-slate-50")}><Highlight text={s} query={value} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
