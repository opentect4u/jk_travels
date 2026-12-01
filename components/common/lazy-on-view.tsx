"use client";

import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from "react";
import { Skeleton } from "@/components/ui/Skeleton";

interface Options {
  /** Reserved height so the page doesn't jump when the section mounts. */
  minHeight?: number;
  /** How early (before entering the viewport) to start loading. */
  rootMargin?: string;
}

/**
 * Lazy-loading factory for below-the-fold CLIENT sections.
 *
 * The section's JS chunk is not downloaded (and nothing is hydrated) until the
 * placeholder scrolls near the viewport. Props must be serialisable because
 * they are passed from a Server Component, e.g.:
 *
 *   export const LazyTestimonials = lazyOnView(() => import("./Testimonials"), { minHeight: 420 });
 */
export function lazyOnView<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>,
  { minHeight = 320, rootMargin = "300px" }: Options = {},
) {
  const Lazy = lazy(loader);

  return function LazyOnView(props: P) {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
      const el = ref.current;
      if (!el) return;
      if (!("IntersectionObserver" in window)) {
        setVisible(true);
        return;
      }
      const io = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setVisible(true);
            io.disconnect();
          }
        },
        { rootMargin },
      );
      io.observe(el);
      return () => io.disconnect();
    }, []);

    const placeholder = <Skeleton className="w-full rounded-none" />;

    return (
      <div ref={ref} style={visible ? undefined : { minHeight }}>
        {visible ? (
          <Suspense fallback={<div style={{ minHeight }}>{placeholder}</div>}>
            <Lazy {...(props as P & React.JSX.IntrinsicAttributes)} />
          </Suspense>
        ) : (
          <div style={{ minHeight }}>{placeholder}</div>
        )}
      </div>
    );
  };
}
