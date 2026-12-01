import type { LucideIcon } from "lucide-react";

export function StatCard({ label, value, icon: Icon }: { label: string; value: string | number | null; icon: LucideIcon }) {
  return (
    <div className="flex items-center gap-4 rounded-xl bg-white p-5 shadow-sm">
      <div className="grid size-12 place-items-center rounded-lg bg-brand/10 text-brand">
        <Icon className="size-6" />
      </div>
      <div>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="text-2xl font-bold text-gray-900">{value ?? "—"}</p>
      </div>
    </div>
  );
}
