"use client";

import Link from "next/link";
import { ChevronDown, ChevronRight, Plus, ShoppingCart, TrendingUp, type LucideIcon } from "lucide-react";
import { isActionLink, isGroupActive, isPathActive, splitSectionLabel, type MenuGroup, type MenuLink, type MenuSection } from "@/config/admin-menu";
import type { MenuController } from "@/lib/admin/useMenuController";
import { useAppPathname } from "@/lib/admin/useAppPathname";
import { cn } from "@/lib/utils/cn";
import { HoverMenu } from "./HoverMenu";

const itemBase = "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors";
const itemTone = (active: boolean, open = false) =>
  active ? "bg-brand/10 text-brand" : open ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900";

const BAND_ICONS: Record<string, LucideIcon> = { Sales: TrendingUp, Purchase: ShoppingCart };

/** One link row. Active also for child pages (Add / Edit), "new" links are highlighted as actions. */
function MenuLinkRow({ link, onNavigate }: { link: MenuLink; onNavigate: () => void }) {
  const pathname = useAppPathname();
  const active = isPathActive(pathname, link.href);
  const action = isActionLink(link.href);
  return (
    <li>
      <Link
        href={link.href}
        prefetch={false}
        role="menuitem"
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm leading-tight transition-colors",
          active ? "bg-brand/10 font-semibold text-brand" : action ? "font-semibold text-brand hover:bg-brand/10" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
        )}
      >
        {active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-brand" aria-hidden />}
        {action && <Plus className="size-4 shrink-0" aria-hidden />}
        <span className="min-w-0 flex-1">{link.label}</span>
        {!action && !active && <ChevronRight className="size-3.5 shrink-0 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
      </Link>
    </li>
  );
}

function SectionBlock({ section, title, onNavigate }: { section: MenuSection; title?: string; onNavigate: () => void }) {
  const Icon = section.icon;
  return (
    <div className="min-w-52">
      {title && (
        <p className="mb-1.5 flex items-center gap-2 px-3 text-xs font-bold uppercase tracking-wider text-slate-500">
          {Icon && <Icon className="size-3.5 text-slate-400" aria-hidden />}
          {title}
        </p>
      )}
      <ul className="space-y-0.5">
        {section.links.map((l) => <MenuLinkRow key={l.href} link={l} onNavigate={onNavigate} />)}
      </ul>
    </div>
  );
}

/**
 * The links of one dropdown, grouped under their section headings (and, for Operations, under Sales / Purchase bands).
 * Used by the desktop panels (`wide` = many sections in columns) and the mobile drawer.
 */
export function MenuSections({ group, onNavigate, wide = false }: { group: MenuGroup; onNavigate: () => void; wide?: boolean }) {
  // bands: consecutive sections sharing the part before " – " ("Sales – Duties", "Sales – Invoice" -> band "Sales")
  const bands: { band?: string; items: { section: MenuSection; title?: string }[] }[] = [];
  for (const section of group.sections ?? []) {
    const { band, name } = splitSectionLabel(section.label);
    const last = bands[bands.length - 1];
    const item = { section, title: band ? name : section.label };
    if (last && last.band === band) last.items.push(item);
    else bands.push({ band, items: [item] });
  }

  return (
    <div className={cn(wide ? "space-y-5" : "space-y-4")}>
      {bands.map((b, i) => {
        const BandIcon = b.band ? BAND_ICONS[b.band] : undefined;
        return (
          <div key={b.band ?? i}>
            {b.band && (
              <div className="mb-2 flex items-center gap-2 px-1">
                <span className="grid size-6 place-items-center rounded-md bg-brand/10 text-brand">{BandIcon ? <BandIcon className="size-3.5" aria-hidden /> : null}</span>
                <span className="text-sm font-bold text-slate-900">{b.band}</span>
                <span className="h-px flex-1 bg-slate-200" aria-hidden />
              </div>
            )}
            <div className={cn(wide ? "grid gap-x-3 gap-y-5 sm:grid-cols-2 xl:grid-cols-4" : "flex flex-wrap gap-x-4 gap-y-4")}>
              {b.items.map(({ section, title }, j) => <SectionBlock key={title ?? j} section={section} title={title} onNavigate={onNavigate} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Centre of the top bar (desktop): Dashboard, Booking, Operations, Report, Master, Role. */
export function MainNav({ groups, ctl }: { groups: MenuGroup[]; ctl: MenuController }) {
  const pathname = useAppPathname();
  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex items-center gap-1">
        {groups.map((group) => {
          const active = isGroupActive(group, pathname);
          const Icon = group.icon;
          const label = (
            <>
              <Icon className="size-4" aria-hidden /> {group.label}
            </>
          );
          return (
            <li key={group.key}>
              {group.href ? (
                <Link href={group.href} prefetch={false} aria-current={active ? "page" : undefined} onClick={ctl.hide} onPointerEnter={ctl.hideSoon} className={cn(itemBase, itemTone(active))}>
                  {label}
                </Link>
              ) : (
                <HoverMenu
                  id={`nav-${group.key}`}
                  ctl={ctl}
                  triggerClassName={cn(itemBase, itemTone(active, ctl.openId === `nav-${group.key}`))}
                  trigger={
                    <>
                      {label}
                      <ChevronDown className={cn("size-3.5 opacity-60 transition-transform", ctl.openId === `nav-${group.key}` && "rotate-180")} aria-hidden />
                    </>
                  }
                  // wide menus are centred under the top bar (can never run off-screen); small ones hang under their button
                  panelPosition={group.wide ? "fixed inset-x-4 top-16 mx-auto w-max max-w-[calc(100vw-2rem)]" : "absolute left-0 top-full pt-2"}
                >
                  <div className={cn("max-h-[calc(100vh-5rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10", group.wide ? "p-5" : "p-3")}>
                    <MenuSections group={group} onNavigate={ctl.hide} wide={group.wide} />
                  </div>
                </HoverMenu>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
