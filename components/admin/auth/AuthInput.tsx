import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

interface InputProps extends Omit<ComponentPropsWithoutRef<"input">, "id" | "name"> {
  id: string;
  name: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  trailing?: ReactNode;
  delay?: number;
}

export function AuthInput({ id, label, hint, icon, trailing, delay = 0, className, ...rest }: InputProps) {
  return (
    <div className="auth-rise" style={{ animationDelay: `${delay}s` }}>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-semibold text-white">
          {label}
        </label>
        {hint && <span className="text-xs text-white/70">{hint}</span>}
      </div>
      <div className="auth-field group flex h-12 items-center gap-3 rounded-xl border border-white/25 bg-white/10 px-4 transition focus-within:border-white/70 focus-within:bg-white/15 focus-within:ring-4 focus-within:ring-white/15 hover:border-white/40">
        <span className="text-white/60 transition group-focus-within:text-white">{icon}</span>
        <input
          id={id}
          className={cn("h-full min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/50", className)}
          {...rest}
        />
        {trailing}
      </div>
    </div>
  );
}
