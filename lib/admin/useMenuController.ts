"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface MenuController {
  openId: string | null;
  show: (id: string) => void;
  hideSoon: () => void;
  hide: () => void;
  toggle: (id: string) => void;
}

/**
 * One controller for the whole top bar, so only ONE dropdown (a nav menu, the bell or the avatar) is open at a time.
 * Hovering opens a menu at once; leaving closes it after a short delay so the pointer can travel into the panel.
 */
export function useMenuController(closeDelayMs = 160): MenuController {
  const [openId, setOpenId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = useCallback(() => clearTimeout(timer.current), []);
  useEffect(() => cancel, [cancel]);

  const show = useCallback((id: string) => { cancel(); setOpenId(id); }, [cancel]);
  const hide = useCallback(() => { cancel(); setOpenId(null); }, [cancel]);
  const hideSoon = useCallback(() => { cancel(); timer.current = setTimeout(() => setOpenId(null), closeDelayMs); }, [cancel, closeDelayMs]);
  const toggle = useCallback((id: string) => { cancel(); setOpenId((cur) => (cur === id ? null : id)); }, [cancel]);

  return useMemo(() => ({ openId, show, hide, hideSoon, toggle }), [openId, show, hide, hideSoon, toggle]);
}
