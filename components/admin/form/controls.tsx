"use client";

import { Check, ChevronDown, ExternalLink, FileText, ImageOff, Loader2, Paperclip, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useBlobUrl } from "@/lib/admin/useBlobUrl";
import { cn } from "@/lib/utils/cn";

/** Shared look of text inputs, selects and textareas. */
export const inputClass = (error?: string) =>
  cn(
    "w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400",
    error ? "border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/20" : "border-slate-300 hover:border-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20",
  );

/** Label + control + hint / error message. The control gets `id`, `aria-invalid` and `aria-describedby` through the render prop. */
export function FormField({ label, required, hint, error, className, aside, children }: { label: string; required?: boolean; hint?: string; error?: string; className?: string; aside?: ReactNode; children: (a: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  const note = id + "-note";
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 flex items-baseline gap-1 text-sm font-semibold text-slate-800">
        {label}
        {required && <span className="text-red-500" aria-hidden>*</span>}
        {aside && <span className="ml-auto text-xs font-medium">{aside}</span>}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error || hint ? note : undefined })}
      {error ? <p id={note} role="alert" className="mt-1.5 text-xs font-medium text-red-600">{error}</p> : hint ? <p id={note} className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

/** A titled card that groups related fields. */
export function FormSection({ icon, title, description, children, fill = false }: { icon: ReactNode; title: string; description?: string; children: ReactNode; /** stretch to the height of the row it sits in */ fill?: boolean }) {
  return (
    <section className={cn("rounded-2xl bg-white ring-1 ring-slate-200", fill && "h-full")}>
      <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">{icon}</span>
        <div>
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          {description && <p className="text-xs text-slate-500">{description}</p>}
        </div>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-4 p-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

const formatSize = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * File picker for an attachment. In the edit form `onViewExisting` opens the saved file and "Remove" marks it for deletion;
 * choosing a new file replaces it. The file itself is held by the parent form and sent with Save.
 */
export function FileField({ label, accept, file, onFile, onViewExisting, removed, onRemoveExisting, error, hint }: {
  label: string; accept: string; file: File | null; onFile: (f: File | null) => void; onViewExisting?: (() => Promise<void>) | null; removed?: boolean; onRemoveExisting?: (remove: boolean) => void; error?: string; hint?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [viewError, setViewError] = useState<string | null>(null);
  const showExisting = onViewExisting && !removed && !file;
  return (
    <FormField label={label} error={error} hint={error ? undefined : hint}>
      {({ id, ...aria }) => (
        <div className={cn("rounded-xl border border-dashed p-3 transition", error ? "border-red-400 bg-red-50/40" : "border-slate-300 bg-slate-50/60 hover:border-brand/60")}>
          <input ref={input} id={id} type="file" accept={accept} className="sr-only" onChange={(e) => { onFile(e.target.files?.[0] ?? null); e.target.value = ""; }} {...aria} />
          {file ? (
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand"><Paperclip className="size-4" /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{file.name}</p><p className="text-xs text-slate-500">{formatSize(file.size)} · will be uploaded on Save</p></div>
              <button type="button" onClick={() => onFile(null)} aria-label="Discard selected file" className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-200"><Trash2 className="size-4" /></button>
            </div>
          ) : showExisting ? (
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-700"><FileText className="size-4" /></span>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-800">File saved</p><button type="button" onClick={() => { setViewError(null); onViewExisting?.().catch((e: Error) => setViewError(e.message)); }} className="text-xs font-semibold text-brand hover:underline">View current file</button>{viewError && <p className="text-xs text-red-600">{viewError}</p>}</div>
              <button type="button" onClick={() => input.current?.click()} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10">Replace</button>
              <button type="button" onClick={() => onRemoveExisting?.(true)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50">Remove</button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"><Upload className="size-4" /> Choose file</button>
              <span className="text-xs text-slate-500">{removed ? <>Will be removed on Save. <button type="button" onClick={() => onRemoveExisting?.(false)} className="font-semibold text-brand hover:underline">Undo</button></> : "No file chosen"}</span>
            </div>
          )}
        </div>
      )}
    </FormField>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  /** Optional colour dot shown beside the label (e.g. label colours). */
  color?: string;
}

/** A small round colour sample. */
export const ColorDot = ({ color }: { color: string }) => <span className="inline-block size-3 shrink-0 rounded-full ring-1 ring-black/15" style={{ background: color }} aria-hidden />;

/**
 * Dropdown with a search box (for long lists such as states and cities). Click or press Enter / Space / ArrowDown to open,
 * type to filter, ArrowUp / ArrowDown to move, Enter to choose, Esc to close. `name` is put on the button so the form can focus it on error.
 * Spread the FormField render-prop arguments onto it (id, aria-invalid, aria-describedby).
 */
/** For "HH:MM" labels: only the hour (the first two characters) is searched. "9" finds 09, "14" finds 14:00 to 14:45, anything typed after the hour is ignored. */
export const matchHour = (label: string, query: string) => {
  const q = query.replace(/\D/g, "").slice(0, 2), hour = label.slice(0, 2);
  return q.length === 0 ? query.trim() === "" : q.length === 1 ? hour.startsWith(q) || hour === `0${q}` : hour === q;
};

/** Moves the cursor to the next (or, with `back`, previous) field of the page after `from`, as Tab would. The lists are drawn in <body>, so the browser's own Tab from their search box would leave the page. */
function focusNeighbour(from: HTMLElement | null, back: boolean) {
  if (!from) return;
  const all = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'))
    .filter((el) => !el.closest("[role=listbox]") && !(el as HTMLInputElement).disabled && !(el instanceof HTMLInputElement && el.type === "hidden") && el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest("[data-floating-menu]"));
  const i = all.indexOf(from);
  all[i + (back ? -1 : 1)]?.focus();
}

/**
 * The drop-down list of the searchable selects. It is drawn in <body> (position: fixed) under the field, so a dialog's or table's scroll area never clips it;
 * when there is more room above the field than below it opens upwards, and its height shrinks to the room that is left (the list inside scrolls).
 */
function FloatingMenu({ anchor, menuRef, children }: { anchor: RefObject<HTMLElement | null>; menuRef: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current, m = menuRef.current;
      if (!a || !m) return;
      const r = a.getBoundingClientRect();
      const gap = 6, edge = 12;
      const below = window.innerHeight - r.bottom - gap - edge, above = r.top - gap - edge;
      const down = below >= Math.min(m.scrollHeight, 340) || below >= above;
      const maxHeight = Math.max(160, down ? below : above);
      setPos(down ? { top: r.bottom + gap, left: r.left, width: r.width, maxHeight } : { bottom: window.innerHeight - r.top + gap, left: r.left, width: r.width, maxHeight });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [anchor, menuRef]);
  return createPortal(
    <div ref={menuRef} data-floating-menu style={{ position: "fixed", top: pos?.top, bottom: pos?.bottom, left: pos?.left ?? 0, width: pos?.width, maxHeight: pos?.maxHeight, opacity: pos ? 1 : 0, pointerEvents: pos ? "auto" : "none" }} // not visibility:hidden: a hidden search box cannot be focused
      className="menu-in z-[70] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
      {children}
    </div>, document.body);
}

export function SearchableSelect({ id, name, value, onChange, options, placeholder = "Select", searchPlaceholder = "Search…", emptyText = "No matches", disabled, error, matches, autoFocus, ...aria }: {
  /** Focus the field when it first appears: the list opens with its search box ready to type in. */
  autoFocus?: boolean;
  id?: string; name?: string; value: string; onChange: (value: string) => void; options: SelectOption[]; placeholder?: string; searchPlaceholder?: string; emptyText?: string; disabled?: boolean; error?: string;
  /** Own rule for what a typed query keeps (default: the label contains the text). */
  matches?: (label: string, query: string) => boolean;
  "aria-invalid"?: boolean; "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();
  const pointer = useRef(false); // a mouse press is focusing the field: the click itself toggles the list
  const quiet = useRef(false);

  useEffect(() => { if (autoFocus) trigger.current?.focus(); }, [autoFocus]);

  const selected = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => (matches ? matches(o.label, q) : o.label.toLowerCase().includes(q))) : options;
  }, [options, query, matches]);

  const openMenu = () => {
    if (disabled) return;
    setQuery("");
    setActive(Math.max(options.findIndex((o) => o.value === value), 0)); // start on the current choice
    setOpen(true);
  };
  const close = (refocus = false) => {
    setOpen(false);
    if (refocus) { quiet.current = true; trigger.current?.focus(); quiet.current = false; } // back on the field, but closed (do not reopen)
  };
  // Reaching the field with Tab opens the list at once (type to filter, Enter to choose). A mouse press, or focus coming back from our own list, does not.
  const onTriggerFocus = (e: React.FocusEvent) => {
    if (pointer.current) { pointer.current = false; return; }
    if (quiet.current || box.current?.contains(e.relatedTarget as Node) || menu.current?.contains(e.relatedTarget as Node)) return;
    openMenu();
  };
  const choose = (o: SelectOption) => {
    onChange(o.value);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);
  // keep the highlighted row in view while moving with the keyboard
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function onSearchKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[active]) choose(shown[active]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") { e.preventDefault(); setOpen(false); quiet.current = true; trigger.current?.focus(); quiet.current = false; focusNeighbour(trigger.current, e.shiftKey); }
  }

  return (
    <div ref={box} className="relative">
      <button
        ref={trigger}
        id={id}
        name={name}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onMouseDown={() => { pointer.current = true; }}
        onFocus={onTriggerFocus}
        onClick={() => { pointer.current = false; if (open) close(); else openMenu(); }}
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); openMenu(); } }}
        className={cn(inputClass(error), "flex items-center justify-between gap-2 text-left", !selected && "text-slate-400")}
        {...aria}
      >
        <span className="flex min-w-0 items-center gap-2">{selected?.color && <ColorDot color={selected.color} />}<span className="truncate">{selected?.label ?? placeholder}</span></span>
        <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <FloatingMenu anchor={box} menuRef={menu}>
          <div className="relative shrink-0 border-b border-slate-100 p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              ref={search}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onSearchKey}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              aria-controls={listId}
              aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              className="h-9 w-full rounded-lg bg-slate-50 pl-8 pr-3 text-sm outline-none placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-brand/20"
            />
          </div>
          <ul ref={list} id={listId} role="listbox" className="max-h-60 min-h-0 flex-1 overflow-y-auto p-1">
            {shown.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-slate-500">{emptyText}</li>
            ) : (
              shown.map((o, i) => (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={o.value === value}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()} // keep focus in the search box
                  onClick={() => choose(o)}
                  className={cn("flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm", i === active ? "bg-brand/10 text-brand" : "text-slate-700", o.value === value && "font-semibold")}
                >
                  <span className="flex min-w-0 items-center gap-2">{o.color && <ColorDot color={o.color} />}<span className="truncate">{o.label}</span></span>
                  {o.value === value && <Check className="size-4 shrink-0" aria-hidden />}
                </li>
              ))
            )}
          </ul>
        </FloatingMenu>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Preview of an attachment (saved on the server, or just chosen in the browser)
// ---------------------------------------------------------------------------------------------------------------------------------

const SHAPES = { photo: "size-28 rounded-xl", signature: "h-24 w-44 rounded-xl", document: "h-28 w-40 rounded-xl" } as const;
export type PreviewShape = keyof typeof SHAPES;

/** Thumbnail of an image, or an embedded first page of a PDF. Click opens the full file in a new tab. */
export function FilePreview({ url, type, status, shape, name }: { url: string | null; type: string; status: "loading" | "ready" | "missing"; shape: PreviewShape; name?: string }) {
  const box = cn("relative grid shrink-0 place-items-center overflow-hidden border border-slate-200 bg-slate-50", SHAPES[shape]);
  if (status === "loading") return <div className={box} aria-busy><Loader2 className="size-5 animate-spin text-slate-400" aria-label="Loading preview" /></div>;
  if (status === "missing" || !url) return <div className={cn(box, "text-slate-400")} title="The file could not be found on the server"><span className="grid place-items-center gap-1 px-2 text-center text-[11px] leading-tight"><ImageOff className="size-5" />File not found</span></div>;
  const open = (
    <a href={url} target="_blank" rel="noreferrer" className="absolute inset-0 grid place-items-end justify-items-end p-1.5 opacity-0 transition-opacity hover:opacity-100 focus:opacity-100" aria-label={`Open ${name ?? "file"} in a new tab`}>
      <span className="rounded-md bg-slate-900/70 p-1 text-white"><ExternalLink className="size-3.5" /></span>
    </a>
  );
  if (type.startsWith("image/")) {
    return (
      <div className={cn(box, "bg-white")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a temporary blob URL cannot go through next/image */}
        <img src={url} alt={name ?? "Preview"} className={cn("size-full", shape === "photo" ? "object-cover" : "object-contain p-1")} />
        {open}
      </div>
    );
  }
  if (type === "application/pdf") {
    return (
      <div className={box}>
        <iframe src={`${url}#toolbar=0&navpanes=0&view=FitH`} title={name ?? "PDF preview"} className="pointer-events-none size-full border-0 bg-white" />
        {open}
      </div>
    );
  }
  return <div className={cn(box, "text-slate-500")}><FileText className="size-8" />{open}</div>;
}

/**
 * Attachment picker WITH preview, for the edit screens. `loadExisting` fetches the saved file (null = nothing saved yet); a file the user
 * just chose is previewed straight away. `canRemove=false` hides "Remove" (e.g. a mandatory signature: it can only be replaced).
 */
export function PreviewFileField({ label, required, accept, shape = "document", file, onFile, loadExisting, cacheKey, removed, onRemoveExisting, canRemove = true, error, hint }: {
  label: string; required?: boolean; accept: string; shape?: PreviewShape; file: File | null; onFile: (f: File | null) => void;
  loadExisting?: (() => Promise<Blob>) | null; cacheKey: string; removed?: boolean; onRemoveExisting?: (remove: boolean) => void; canRemove?: boolean; error?: string; hint?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const hasSaved = Boolean(loadExisting) && !removed && !file;

  const loadChosen = useMemo(() => (file ? () => Promise.resolve<Blob>(file) : null), [file]);
  const chosen = useBlobUrl(loadChosen, `chosen:${cacheKey}:${file?.name}:${file?.size}:${file?.lastModified}`);
  const saved = useBlobUrl(hasSaved ? (loadExisting ?? null) : null, `saved:${cacheKey}`);
  const preview = file ? chosen : hasSaved ? saved : null;

  return (
    <FormField label={label} required={required} error={error} hint={error ? undefined : hint}>
      {({ id, ...aria }) => (
        <div className={cn("rounded-xl border border-dashed p-3 transition", error ? "border-red-400 bg-red-50/40" : "border-slate-300 bg-slate-50/60 hover:border-brand/60")}>
          <input ref={input} id={id} type="file" accept={accept} className="sr-only" onChange={(e) => { onFile(e.target.files?.[0] ?? null); e.target.value = ""; }} {...aria} />
          <div className="flex items-center gap-4">
            {preview && <FilePreview {...preview} shape={shape} name={file?.name ?? label} />}
            <div className="min-w-0 flex-1 space-y-2">
              {file ? (
                <p className="text-sm"><span className="block truncate font-semibold text-slate-800"><Paperclip className="mr-1 inline size-3.5" />{file.name}</span><span className="text-xs text-slate-500">{formatSize(file.size)} · will be saved when you press Save</span></p>
              ) : hasSaved ? (
                <p className="text-sm font-semibold text-slate-800">File saved <span className="block text-xs font-normal text-slate-500">Hover the preview to open it in full.</span></p>
              ) : (
                <p className="text-sm text-slate-500">{removed ? "Will be removed when you press Save." : "No file chosen yet."}</p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"><Upload className="size-3.5" />{file || hasSaved ? "Replace" : "Choose file"}</button>
                {file && <button type="button" onClick={() => onFile(null)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200"><X className="size-3.5" />Discard</button>}
                {hasSaved && canRemove && <button type="button" onClick={() => onRemoveExisting?.(true)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"><Trash2 className="size-3.5" />Remove</button>}
                {removed && <button type="button" onClick={() => onRemoveExisting?.(false)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10">Undo</button>}
              </div>
            </div>
          </div>
        </div>
      )}
    </FormField>
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Small choice controls
// ---------------------------------------------------------------------------------------------------------------------------------

/** On / off switch with a title and a line of explanation. */
export function ToggleField({ name, label, description, checked, onChange, disabled, error, onLabel = "On", offLabel = "Off" }: {
  name: string; label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; error?: string; onLabel?: string; offLabel?: string;
}) {
  return (
    <div>
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-800">{label}</p>{description && <p className="text-xs text-slate-500">{description}</p>}</div>
        <span className={cn("text-xs font-bold", checked ? "text-emerald-600" : "text-slate-400")}>{checked ? onLabel : offLabel}</span>
        <button type="button" role="switch" name={name} aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50", checked ? "bg-emerald-500" : "bg-slate-300")}>
          <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform", checked && "translate-x-5")} />
        </button>
      </div>
      {error && <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

/** A few mutually exclusive choices shown side by side (e.g. Male / Female). */
export function SegmentedField({ id, name, value, onChange, options, error, ...aria }: {
  id?: string; name: string; value: string; onChange: (v: string) => void; options: SelectOption[]; error?: string; "aria-invalid"?: boolean; "aria-describedby"?: string;
}) {
  return (
    <div id={id} role="radiogroup" className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-xl border bg-slate-50 p-1", error ? "border-red-400" : "border-slate-300")} {...aria}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" name={i === 0 ? name : undefined} aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors", value === o.value ? "bg-white text-brand shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Pick several items from a searchable list; chosen ones show as removable chips. `disabled` shows them read-only (the "locked" case). */
export function SearchableMultiSelect({ id, name, values, onChange, options, placeholder = "Select", searchPlaceholder = "Search…", disabled, error, ...aria }: {
  id?: string; name?: string; values: string[]; onChange: (v: string[]) => void; options: SelectOption[]; placeholder?: string; searchPlaceholder?: string; disabled?: boolean; error?: string;
  "aria-invalid"?: boolean; "aria-describedby"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();
  const chosen = options.filter((o) => values.includes(o.value));
  const shown = useMemo(() => { const q = query.trim().toLowerCase(); return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options; }, [options, query]);
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const pointer = useRef(false);
  const quiet = useRef(false);
  const openMenu = () => { setQuery(""); setActive(0); setOpen(true); };
  const closeMenu = (refocus: boolean) => { setOpen(false); if (refocus) { quiet.current = true; trigger.current?.focus(); quiet.current = false; } };
  // same as the single select: Tab onto the field opens the list; Up / Down + Enter pick, Esc closes, Tab leaves
  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[active]) toggle(shown[active].value); }
    else if (e.key === "Tab") { e.preventDefault(); setOpen(false); quiet.current = true; trigger.current?.focus(); quiet.current = false; focusNeighbour(trigger.current, e.shiftKey); }
  };

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node) && setOpen(false);
    // capture phase + stopPropagation: Esc only closes the list, not a dialog the list sits in
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); closeMenu(true); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc, true); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      {/* a click anywhere on the field opens the list (not only the Edit / Select button); removing a chip opens it too */}
      <div onClick={() => { if (!disabled && !open) openMenu(); }} className={cn(inputClass(error), "flex min-h-[2.75rem] flex-wrap items-center gap-1.5 py-1.5", disabled ? "bg-slate-50" : "cursor-pointer")}>
        {chosen.length === 0 && <span className="text-slate-400">{placeholder}</span>}
        {chosen.map((o) => (
          <span key={o.value} className="inline-flex items-center gap-1 rounded-lg bg-brand/10 py-1 pl-2.5 pr-1.5 text-xs font-semibold text-brand">
            {o.label}
            {!disabled && <button type="button" onClick={(e) => { e.stopPropagation(); toggle(o.value); if (!open) openMenu(); }} aria-label={`Remove ${o.label}`} className="grid size-4 place-items-center rounded hover:bg-brand/20"><X className="size-3" /></button>}
          </span>
        ))}
        {!disabled && (
          <button id={id} name={name} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} ref={trigger}
            onMouseDown={() => { pointer.current = true; }}
            onFocus={(e) => { if (pointer.current) { pointer.current = false; return; } if (quiet.current || box.current?.contains(e.relatedTarget as Node) || menu.current?.contains(e.relatedTarget as Node)) return; openMenu(); }}
            onClick={(e) => { e.stopPropagation(); pointer.current = false; if (open) setOpen(false); else openMenu(); }} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100" {...aria}>
            {chosen.length ? "Edit" : "Select"} <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
          </button>
        )}
      </div>
      {open && (
        <FloatingMenu anchor={box} menuRef={menu}>
          <div className="relative shrink-0 border-b border-slate-100 p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input ref={search} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onSearchKey} placeholder={searchPlaceholder} aria-label={searchPlaceholder} autoComplete="off" className="h-9 w-full rounded-lg bg-slate-50 pl-8 pr-3 text-sm outline-none placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-brand/20" />
          </div>
          <ul id={listId} role="listbox" aria-multiselectable className="max-h-56 min-h-0 flex-1 overflow-y-auto p-1">
            {shown.length === 0 ? <li className="px-3 py-6 text-center text-sm text-slate-500">No matches</li> : shown.map((o, i) => {
              const on = values.includes(o.value);
              return (
                <li key={o.value} role="option" aria-selected={on}>
                  <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => toggle(o.value)} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm", i === active ? "bg-slate-100" : "hover:bg-slate-100", on && "font-semibold text-brand")}>
                    <span className={cn("grid size-4 shrink-0 place-items-center rounded border", on ? "border-brand bg-brand text-white" : "border-slate-300")}>{on && <Check className="size-3" />}</span>
                    <span className="truncate">{o.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </FloatingMenu>
      )}
    </div>
  );
}

