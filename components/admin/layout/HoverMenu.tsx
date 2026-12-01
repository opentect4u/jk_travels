"use client";

import { useRef, type ReactNode } from "react";
import type { MenuController } from "@/lib/admin/useMenuController";
import { cn } from "@/lib/utils/cn";

interface Props {
  id: string;
  ctl: MenuController;
  /** Content of the trigger button. */
  trigger: ReactNode;
  triggerClassName?: string;
  /** Accessible name of the trigger when it is only an icon. */
  label?: string;
  /** Positioning classes of the panel wrapper (e.g. "absolute left-0 top-full pt-2"). */
  panelPosition: string;
  children: ReactNode;
}

/**
 * A top-bar dropdown: opens on mouse hover AND on click/tap/keyboard (Enter/Space), closes on leave, Esc or an outside click
 * (those two are handled once by the Topbar through the controller).
 */
export function HoverMenu({ id, ctl, trigger, triggerClassName, label, panelPosition, children }: Props) {
  const pointer = useRef<string>("");
  const open = ctl.openId === id;

  return (
    <div
      className="relative"
      onPointerEnter={(e) => e.pointerType === "mouse" && ctl.show(id)}
      onPointerLeave={(e) => e.pointerType === "mouse" && ctl.hideSoon()}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onPointerDown={(e) => { pointer.current = e.pointerType; }}
        // mouse: hover already opened it, so a click keeps it open; touch / keyboard: toggle
        onClick={() => (pointer.current === "mouse" ? ctl.show(id) : ctl.toggle(id))}
        onKeyDown={() => { pointer.current = ""; }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div role="menu" className={cn("menu-in z-50", panelPosition)}>
          {children}
        </div>
      )}
    </div>
  );
}
