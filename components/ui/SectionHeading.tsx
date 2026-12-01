import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

interface SectionHeadingProps {
  eyebrow?: string;
  title: ReactNode;
  description?: string;
  align?: "center" | "left";
  className?: string;
}

/** Eyebrow + title (+ description) block used by almost every section. */
export function SectionHeading({ eyebrow, title, description, align = "center", className }: SectionHeadingProps) {
  return (
    <div className={cn("mb-10", align === "center" ? "text-center" : "text-left", className)}>
      {eyebrow && (
        <>
          <Image
            src="/images/sec-line-1.png"
            alt=""
            width={120}
            height={14}
            className={cn("mb-2 h-auto w-auto", align === "center" && "mx-auto")}
          />
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">{eyebrow}</p>
        </>
      )}
      <h2 className="mt-1 text-3xl font-light uppercase text-ink [&_b]:font-extrabold">{title}</h2>
      {description && <p className="mx-auto mt-3 max-w-2xl text-muted">{description}</p>}
    </div>
  );
}
