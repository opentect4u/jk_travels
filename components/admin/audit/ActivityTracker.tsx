"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "@/lib/admin/auth";
import { describeClick, flushActivity, setActivityCsrf, trackActivity } from "@/lib/admin/activityTracker";
import { crumbsFor } from "@/components/admin/layout/Breadcrumbs";

/**
 * Mounted once by AdminShell. Reports to the audit trail which screen the signed-in user opens and what they click on
 * ("Ravi clicked on 'Add supplier' button"). Renders nothing.
 */
export function ActivityTracker() {
  const pathname = usePathname();
  const { data } = useSession();
  const csrf = data?.csrfToken ?? null;

  useEffect(() => {
    setActivityCsrf(csrf);
    return () => setActivityCsrf(null);
  }, [csrf]);

  // clicks (captured at the document so every button, link and menu item is covered without touching each screen)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const hit = describeClick(e.target);
      if (hit) trackActivity({ type: "CLICK", label: hit.label, kind: hit.kind, path: window.location.pathname });
    };
    const onHide = () => { if (document.visibilityState === "hidden") flushActivity(); };
    document.addEventListener("click", onClick, true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushActivity);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushActivity);
    };
  }, []);

  // opened screens: "Master › Suppliers › Suppliers Details"; an /edit screen is flagged EDIT
  useEffect(() => {
    if (!csrf) return;
    const label = crumbsFor(pathname).map((c) => c.label).join(" › ");
    trackActivity({ type: /\/edit\/?$/.test(pathname) ? "EDIT" : "VIEW", label, path: pathname });
  }, [pathname, csrf]);

  return null;
}
