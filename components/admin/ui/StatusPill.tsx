import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const TONES = {
  valid: ["Valid", "bg-emerald-100 text-emerald-700"],
  expiring: ["Expiring soon", "bg-amber-100 text-amber-800"],
  expired: ["Expired", "bg-red-100 text-red-700"],
} as const;

/** Coloured pill for a licence / document validity: valid, expiring soon or expired. */
export function ValidityPill({ status, className }: { status: keyof typeof TONES; className?: string }) {
  const [label, tone] = TONES[status];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", tone, className)}>{status !== "valid" && <TriangleAlert className="size-3" aria-hidden />}{label}</span>;
}
