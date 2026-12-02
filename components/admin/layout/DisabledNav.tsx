import { Lock } from "lucide-react";
import type { MenuGroup } from "@/config/admin-menu";

/** The main menu of an employee who has no role yet: the same headings, greyed out and not clickable. */
export function DisabledNav({ groups }: { groups: MenuGroup[] }) {
  return (
    <nav aria-label="Main menu (disabled until a role is assigned)" className="hidden items-center gap-1 lg:flex">
      {groups.map((g) => {
        const Icon = g.icon;
        return (
          <span key={g.key} aria-disabled="true" title="Available once a role is assigned to you" className="flex cursor-not-allowed select-none items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-300">
            <Icon className="size-4" aria-hidden />
            {g.label}
          </span>
        );
      })}
      <Lock className="ml-1 size-4 text-slate-300" aria-hidden />
    </nav>
  );
}
