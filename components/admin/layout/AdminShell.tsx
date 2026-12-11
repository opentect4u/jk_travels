import type { ReactNode } from "react";
import { ActivityTracker } from "@/components/admin/audit/ActivityTracker";
import { BreadcrumbProvider } from "./BreadcrumbContext";
import { Breadcrumbs } from "./Breadcrumbs";
import { ScopeBadge } from "./ScopeBadge";
import { Topbar } from "./Topbar";

/**
 * GLOBAL frame of every signed-in admin page:  top bar -> breadcrumbs -> page body (children).
 * Pages only render their own content; the header and breadcrumbs come from here.
 * There is deliberately no footer (the legacy app had none). To add one later, render it after <main>.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <BreadcrumbProvider>
    <div className="flex min-h-screen flex-col">
      <ActivityTracker />
      <Topbar />
      <main className="mx-auto w-full max-w-[2400px] flex-1 px-4 py-5 md:px-6 2xl:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Breadcrumbs />
          <ScopeBadge />
        </div>
        {children}
      </main>
    </div>
    </BreadcrumbProvider>
  );
}
