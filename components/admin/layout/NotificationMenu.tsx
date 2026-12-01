"use client";

import Link from "next/link";
import { Bell, BellOff } from "lucide-react";
import type { MenuController } from "@/lib/admin/useMenuController";
import { HoverMenu } from "./HoverMenu";

/**
 * Bell. There is no notifications API yet, so it shows an empty state and no badge.
 * When it exists: pass the unread count and the items in here (the badge below is the only thing to switch on).
 */
export function NotificationMenu({ ctl, unread = 0 }: { ctl: MenuController; unread?: number }) {
  return (
    <HoverMenu
      id="bell"
      ctl={ctl}
      label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      triggerClassName="relative grid size-10 place-items-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
      trigger={
        <>
          <Bell className="size-5" aria-hidden />
          {unread > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-4 text-white ring-2 ring-white">{unread > 9 ? "9+" : unread}</span>}
        </>
      }
      panelPosition="absolute right-0 top-full pt-2"
    >
      <div className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
        <div className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">Notifications</div>
        <div className="grid place-items-center gap-2 px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-slate-100 text-slate-400"><BellOff className="size-6" /></span>
          <p className="text-sm font-semibold text-slate-800">You&apos;re all caught up</p>
          <p className="text-xs text-slate-500">New alerts and reminders will show up here.</p>
        </div>
        <Link href="/admin/notifications" prefetch={false} onClick={ctl.hide} className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-brand hover:bg-slate-50">
          View all
        </Link>
      </div>
    </HoverMenu>
  );
}
