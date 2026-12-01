"use client";

import Link from "next/link";
import { ChevronRight, House } from "lucide-react";
import { findPage, HOME_HREF, type Crumb } from "@/config/admin-menu";
import { useAppPathname } from "@/lib/admin/useAppPathname";
import { useBreadcrumbLabels } from "./BreadcrumbContext";

/** "booking-groups" -> "Booking Groups" (fallback label for a URL part that is not in the menu). */
const humanize = (segment: string) => decodeURIComponent(segment).replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Trail for a path: Home > menu group > section > page (from config/admin-menu.ts); unknown pages fall back to the URL parts. */
export function crumbsFor(pathname: string): Crumb[] {
  const home: Crumb = { label: "Home", href: HOME_HREF };
  if (pathname.replace(/\/+$/, "") === HOME_HREF) return [{ label: "Home" }, { label: "Dashboard" }];
  const info = findPage(pathname);
  if (info) return [home, ...info.crumbs];
  const parts = pathname.split("/").filter(Boolean).slice(1); // drop "admin"
  return [home, ...parts.map((p, i) => ({ label: humanize(p), href: i < parts.length - 1 ? `/admin/${parts.slice(0, i + 1).join("/")}` : undefined }))];
}

/**
 * GLOBAL breadcrumbs, rendered once by AdminShell above every page body - pages do nothing.
 * A page with dynamic content (e.g. "Booking JK123") can pass its own `items` to override the automatic trail.
 */
export function Breadcrumbs({ items }: { items?: Crumb[] }) {
  const pathname = useAppPathname();
  const labels = useBreadcrumbLabels();
  const crumbs = (items ?? crumbsFor(pathname)).map((c) => (c.path && labels[c.path] ? { ...c, label: labels[c.path] } : c));
  const last = crumbs.length - 1;

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-slate-500">
        {crumbs.map((c, i) => (
          <li key={`${i}-${c.label}`} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5 text-slate-300" aria-hidden />}
            {i === 0 && <House className="size-4 text-slate-400" aria-hidden />}
            {c.href && i !== last ? (
              <Link href={c.href} prefetch={false} className="rounded px-1 py-0.5 font-medium hover:bg-slate-100 hover:text-brand">
                {c.label}
              </Link>
            ) : (
              <span aria-current={i === last ? "page" : undefined} className={i === last ? "px-1 font-semibold text-slate-900" : "px-1"}>
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
