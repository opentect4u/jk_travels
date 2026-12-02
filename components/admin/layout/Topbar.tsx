"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu } from "lucide-react";
import { HOME_HREF, menuForUser } from "@/config/admin-menu";
import { useSession } from "@/lib/admin/auth";
import { useMenuController } from "@/lib/admin/useMenuController";
import { BrandLogo } from "../ui/BrandLogo";
import { DisabledNav } from "./DisabledNav";
import { MainNav } from "./MainNav";
import { MobileNav } from "./MobileNav";
import { NotificationMenu } from "./NotificationMenu";
import { UserMenu } from "./UserMenu";

/**
 * GLOBAL top bar, rendered once by AdminShell:  logo (left) | main menu (centre) | bell + avatar (right).
 * Menu content comes from config/admin-menu.ts, filtered by the signed-in user's role.
 */
export function Topbar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const ctl = useMenuController();
  // the drawer is open only for the path it was opened on, so navigating (even with Back) closes it
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const bar = useRef<HTMLElement>(null);
  const noRole = Boolean(session && session.user.role === null); // no role assigned yet: the menus are shown disabled
  const groups = menuForUser(noRole ? ["*"] : session?.permissions); // a user with no role sees the full menu, greyed out

  // close everything on navigation, on Esc and on a click outside the bar
  const { hide } = ctl;
  useEffect(() => { hide(); }, [pathname, hide]);
  useEffect(() => {
    const away = (e: MouseEvent) => !bar.current?.contains(e.target as Node) && hide();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [hide]);

  return (
    <header ref={bar} className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <div className="grid h-16 grid-cols-[1fr_auto] items-center gap-4 px-4 lg:grid-cols-[1fr_auto_1fr] lg:px-6">
        <div className="flex items-center gap-2">
          {!noRole && (
            <button type="button" onClick={() => setDrawerPath(pathname)} aria-label="Open menu" className="grid size-10 place-items-center rounded-full text-slate-600 hover:bg-slate-100 lg:hidden">
              <Menu className="size-5" />
            </button>
          )}
          <Link href={HOME_HREF} prefetch={false} aria-label="JK Travels - Dashboard" onClick={hide}>
            <BrandLogo priority />
          </Link>
        </div>

        {noRole ? <DisabledNav groups={groups} /> : <MainNav groups={groups} ctl={ctl} />}

        <div className="flex items-center justify-end gap-1.5">
          <NotificationMenu ctl={ctl} />
          <UserMenu ctl={ctl} />
        </div>
      </div>
      {!noRole && <MobileNav groups={groups} open={drawerPath === pathname} onClose={() => setDrawerPath(null)} />}
    </header>
  );
}
