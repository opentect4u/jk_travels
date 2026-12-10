"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Buttons shown in the header, left of the close button (hidden when printing). */
  actions?: ReactNode;
  size?: "md" | "lg" | "xl" | "wide";
  children: ReactNode;
}

const widths = { md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl", wide: "max-w-[min(96vw,84rem)]" } as const; // wide: as wide as the screen allows (up to 84rem), for tables that must stay on one line

/**
 * Accessible dialog (Esc / backdrop click / close button, focus moved in and restored, page scroll locked).
 * It is rendered straight into <body> and marked `data-print-root`: when printing, styles/admin.css hides everything else,
 * so `window.print()` prints just the dialog's content (header buttons carry `print:hidden`).
 */
export function Modal({ open, onClose, title, actions, size = "lg", children }: Props) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", esc);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div data-print-root className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[2px] sm:p-8 print:static print:block print:overflow-visible print:bg-transparent print:p-0" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn("menu-in my-auto w-full overflow-hidden rounded-2xl bg-white shadow-2xl outline-none print:my-0 print:max-w-none print:rounded-none print:shadow-none", widths[size])}
      >
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-5 py-3.5 print:hidden">
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-bold text-slate-900">{title}</h2>
          {actions}
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="size-5" /></button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
