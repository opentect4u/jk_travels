"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { useCan } from "@/lib/admin/permissions";
import type { Operation } from "@/config/permissions";
import { cn } from "@/lib/utils/cn";

export interface ActionItem {
  label: string;
  /** A link item. Give either `href` or `onSelect`. */
  href?: string;
  /** A button item: called when it is chosen (e.g. opens a dialog). */
  onSelect?: () => void;
  /** Shown greyed out and not clickable (a feature that is not available yet); `hint` explains why. */
  disabled?: boolean;
  hint?: string;
  /** Red text (for destructive actions such as cancelling). */
  danger?: boolean;
  icon?: ReactNode;
  /** A number shown on the right (e.g. how many addresses). */
  count?: number;
  /** The permission needed to see this item ("<page>.<op>"); an item without it is shown to everybody. */
  perm?: { page: string; op?: Operation };
}

/**
 * "More" menu of a table row: a button that opens a list of links. The list is drawn in <body> (position: fixed) so the table's
 * scroll area cannot clip it. Closes on Esc, outside click, scroll or choosing an item.
 */
export function ActionMenu({ items: allItems, label = "Manage", ariaLabel }: { items: ActionItem[]; label?: string; ariaLabel: string }) {
  const can = useCan();
  const items = allItems.filter((it) => !it.perm || can(it.perm.page, it.perm.op ?? "view")); // only what this user may open
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const open = pos !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPos(null);
    const outside = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); button.current?.focus(); } };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    menu.current?.querySelector<HTMLElement>("a, button:not([disabled])")?.focus();
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open]);

  function toggle() {
    if (open) return setPos(null);
    const r = button.current!.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    // not enough room underneath -> open upwards
    setPos({ top: below < items.length * 40 + 24 ? Math.max(8, r.top - items.length * 40 - 16) : r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
  }

  if (items.length === 0) return null; // nothing this user may open
  return (
    <>
      <button ref={button} type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={ariaLabel}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
        <span className="hidden sm:inline">{label}</span><ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div ref={menu} id={id} role="menu" style={{ top: pos.top, right: pos.right }} className="menu-in fixed z-[70] w-60 overflow-hidden rounded-xl bg-white py-1.5 shadow-xl ring-1 ring-slate-200">
          {items.map((it) => {
            const row = (
              <>
                <span className={it.danger ? "text-red-400" : "text-slate-400"} aria-hidden>{it.icon}</span>
                <span className="flex-1">{it.label}{it.hint && <span className="block text-[11px] font-normal text-slate-400">{it.hint}</span>}</span>
                {it.count !== undefined && <span className={cn("min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-bold tabular-nums", it.count ? "bg-brand/10 text-brand" : "bg-slate-100 text-slate-400")}>{it.count.toLocaleString("en-IN")}</span>}
              </>
            );
            const cls = cn("flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm font-medium outline-none", it.danger ? "text-red-600 hover:bg-red-50 focus:bg-red-50" : "text-slate-700 hover:bg-slate-50 focus:bg-slate-50", it.disabled && "cursor-not-allowed opacity-50 hover:bg-transparent");
            return it.href && !it.disabled ? (
              <Link key={it.label} href={it.href} prefetch={false} role="menuitem" onClick={() => setPos(null)} className={cls}>{row}</Link>
            ) : (
              <button key={it.label} type="button" role="menuitem" disabled={it.disabled} onClick={() => { setPos(null); it.onSelect?.(); }} className={cls}>{row}</button>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
