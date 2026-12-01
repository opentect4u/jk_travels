"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { isGroupActive, type MenuGroup } from "@/config/admin-menu";
import { useAppPathname } from "@/lib/admin/useAppPathname";
import { cn } from "@/lib/utils/cn";
import { BrandLogo } from "../ui/BrandLogo";
import { MenuSections } from "./MainNav";

/** Slide-in menu for phones / tablets (the centre nav is hidden below the lg breakpoint). */
export function MobileNav({ groups, open, onClose }: { groups: MenuGroup[]; open: boolean; onClose: () => void }) {
  // mounted only while open, so every opening starts fresh with the current group expanded
  return open ? <Drawer groups={groups} onClose={onClose} /> : null;
}

function Drawer({ groups, onClose }: { groups: MenuGroup[]; onClose: () => void }) {
  const pathname = useAppPathname();
  const [choice, setChoice] = useState<string | null | undefined>(undefined); // undefined = user has not touched it yet
  const expanded = choice === undefined ? (groups.find((g) => !g.href && isGroupActive(g, pathname))?.key ?? null) : choice;
  const setExpanded = setChoice;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex lg:hidden">
      <div className="menu-in flex w-80 max-w-[85vw] flex-col bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label="Menu">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4">
          <BrandLogo />
          <button type="button" onClick={onClose} aria-label="Close menu" className="grid size-10 place-items-center rounded-full text-slate-600 hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto p-3">
          <ul className="space-y-1">
            {groups.map((g) => {
              const Icon = g.icon;
              const active = isGroupActive(g, pathname);
              const isOpen = expanded === g.key;
              const tone = cn("flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold", active ? "bg-brand/10 text-brand" : "text-slate-700 hover:bg-slate-100");
              return (
                <li key={g.key}>
                  {g.href ? (
                    <Link href={g.href} prefetch={false} onClick={onClose} className={tone}><Icon className="size-5" aria-hidden /> {g.label}</Link>
                  ) : (
                    <>
                      <button type="button" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : g.key)} className={tone}>
                        <Icon className="size-5" aria-hidden /> <span className="flex-1 text-left">{g.label}</span>
                        <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden />
                      </button>
                      {isOpen && (
                        <div className="mb-2 ml-4 border-l border-slate-200 pl-2 pt-1">
                          <MenuSections group={g} onNavigate={onClose} />
                        </div>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <button type="button" aria-label="Close menu" onClick={onClose} className="flex-1 bg-slate-900/50" />
    </div>
  );
}
