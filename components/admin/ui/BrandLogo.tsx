import Image from "next/image";
import { cn } from "@/lib/utils/cn";

/**
 * The JK Travels logo (public/images/logo.png, 300x80, dark lettering). Use `onDark` on dark/photo backgrounds:
 * it sits the logo on a white rounded chip so it stays readable.
 */
export function BrandLogo({ className, onDark = false, priority = false }: { className?: string; onDark?: boolean; priority?: boolean }) {
  return (
    <span className={cn("inline-flex items-center", onDark && "rounded-xl bg-white px-3 py-1.5 shadow-lg shadow-black/20 ring-1 ring-white/60", className)}>
      <Image src="/images/logo.png" alt="JK Travels" width={300} height={80} priority={priority} className="h-9 w-auto" />
    </span>
  );
}
