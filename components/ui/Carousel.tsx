"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface CarouselProps {
  children: ReactNode[];
  /** Tailwind classes giving each slide its width, e.g. "basis-full md:basis-1/3". */
  itemClassName?: string;
  autoplayMs?: number;
  className?: string;
  label: string;
}

/**
 * Dependency-free scroll-snap carousel. Reused for car lists, service galleries
 * and testimonials. Autoplay pauses on hover/focus and when the tab is hidden.
 */
export function Carousel({ children, itemClassName = "basis-full", autoplayMs, className, label }: CarouselProps) {
  const track = useRef<HTMLDivElement>(null);
  const paused = useRef(false);

  const scrollByPage = useCallback((dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    if (dir === 1 && atEnd) el.scrollTo({ left: 0, behavior: "smooth" });
    else el.scrollBy({ left: dir * el.clientWidth, behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (!autoplayMs) return;
    const id = setInterval(() => {
      if (!paused.current && !document.hidden) scrollByPage(1);
    }, autoplayMs);
    return () => clearInterval(id);
  }, [autoplayMs, scrollByPage]);

  return (
    <div
      className={cn("relative", className)}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)}
      onBlur={() => (paused.current = false)}
    >
      <div
        ref={track}
        className="flex snap-x snap-mandatory gap-6 overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children.map((child, i) => (
          <div key={i} className={cn("shrink-0 snap-start", itemClassName)}>
            {child}
          </div>
        ))}
      </div>
      <div className="mt-6 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => scrollByPage(-1)}
          aria-label="Previous"
          className="grid size-10 place-items-center rounded-full border border-line bg-white text-ink transition hover:bg-brand hover:text-white"
        >
          <ChevronLeft className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => scrollByPage(1)}
          aria-label="Next"
          className="grid size-10 place-items-center rounded-full border border-line bg-white text-ink transition hover:bg-brand hover:text-white"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>
    </div>
  );
}
