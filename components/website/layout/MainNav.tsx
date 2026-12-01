"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface NavItem {
  label: string;
  href?: string;
  children?: { label: string; href: string }[];
}

export function MainNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<string | null>(null);

  const isActive = (item: NavItem) =>
    item.href
      ? item.href === "/"
        ? pathname === "/"
        : pathname.startsWith(item.href)
      : item.children?.some((c) => pathname.startsWith(c.href));

  return (
    <nav aria-label="Main">
      <button
        type="button"
        className="grid size-10 place-items-center rounded-md border border-line md:hidden"
        aria-expanded={open}
        aria-label="Toggle menu"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>

      <ul
        className={cn(
          "absolute inset-x-0 top-full z-40 flex-col gap-1 border-t border-line bg-white px-4 py-3 shadow-lg",
          "md:static md:flex md:flex-row md:items-center md:gap-1 md:border-0 md:p-0 md:shadow-none",
          open ? "flex" : "hidden",
        )}
      >
        {items.map((item) => (
          <li key={item.label} className="group relative">
            {item.children ? (
              <>
                <button
                  type="button"
                  onClick={() => setSub(sub === item.label ? null : item.label)}
                  className={cn(
                    "flex w-full items-center gap-1 px-3 py-2 text-sm font-semibold uppercase hover:text-brand",
                    isActive(item) ? "text-brand" : "text-ink",
                  )}
                >
                  {item.label}
                  <ChevronDown className="size-4" />
                </button>
                <ul
                  className={cn(
                    "min-w-52 bg-white md:absolute md:left-0 md:top-full md:hidden md:border md:border-line md:shadow-lg md:group-hover:block md:group-focus-within:block",
                    sub === item.label ? "block pl-4" : "hidden",
                  )}
                >
                  {item.children.map((c) => (
                    <li key={c.href}>
                      <Link
                        href={c.href}
                        onClick={() => setOpen(false)}
                        className="block px-4 py-2 text-sm hover:bg-surface hover:text-brand"
                      >
                        {c.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Link
                href={item.href!}
                onClick={() => setOpen(false)}
                className={cn(
                  "block px-3 py-2 text-sm font-semibold uppercase hover:text-brand",
                  isActive(item) ? "text-brand" : "text-ink",
                )}
              >
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
