"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { CircleCheck, X } from "lucide-react";

type Message = string | ((params: URLSearchParams) => string);

/**
 * Success banner shown after returning from an add / edit form (?saved=created|updated); fades out by itself.
 * Needs a <Suspense> around the page (it reads the URL).  messages = { created: "Branch added.", updated: (p) => `Saved ${p.get("code")}` }
 */
export function SavedBanner({ messages }: { messages: Record<string, Message> }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const saved = params.get("saved");
  const template = saved ? messages[saved] : undefined;
  const message = typeof template === "function" ? template(params) : template;

  const dismiss = () => {
    const next = new URLSearchParams(params.toString());
    next.delete("saved");
    next.delete("code");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(dismiss, 7000);
    return () => clearTimeout(t);
  });

  if (!message) return null;
  return (
    <div role="status" className="menu-in mb-4 flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
      <CircleCheck className="size-5 shrink-0" /> <span className="flex-1">{message}</span>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="grid size-7 place-items-center rounded-lg hover:bg-emerald-100"><X className="size-4" /></button>
    </div>
  );
}
